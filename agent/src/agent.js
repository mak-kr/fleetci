import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decideDeployment } from "./decision.js";
import { deployContainer } from "./docker.js";

function repoPath(name) {
  return fileURLToPath(new URL(`../../fleet/${name}`, import.meta.url));
}

function defaultPaths() {
  return {
    desiredPath: process.env.FLEET_DESIRED_PATH ?? repoPath("desired.json"),
    desiredUrl: process.env.FLEET_DESIRED_URL,
    desiredCachePath:
      process.env.FLEET_DESIRED_CACHE_PATH ??
      "/var/lib/fleet/desired-cache.json",
    groupPath: process.env.FLEET_GROUP_PATH ?? "/etc/fleet/group",
    currentPath:
      process.env.FLEET_CURRENT_PATH ?? "/var/lib/fleet/current.json",
  };
}

async function writeJsonAtomic(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const tmpPath = `${path}.tmp`;
  await writeFile(tmpPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(tmpPath, path);
}

async function readDesired({ desiredPath, desiredUrl, desiredCachePath, fetchFn }) {
  if (!desiredUrl) {
    return {
      desired: JSON.parse(await readFile(desiredPath, "utf8")),
      desiredSource: "file",
    };
  }
  try {
    const response = await fetchFn(desiredUrl, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`desired URL a repondu ${response.status}`);
    }
    const desired = await response.json();
    await writeJsonAtomic(desiredCachePath, desired).catch(() => {});
    return { desired, desiredSource: "url" };
  } catch (urlError) {
    try {
      const desired = JSON.parse(await readFile(desiredCachePath, "utf8"));
      return { desired, desiredSource: "cache", desiredError: urlError.message };
    } catch {
      throw urlError;
    }
  }
}

export async function runOnce(
  { desiredPath, desiredUrl, desiredCachePath, groupPath, currentPath } =
    defaultPaths(),
  { fetchFn = fetch } = {},
) {
  let desired;
  let desiredSource;
  let desiredError;
  try {
    ({ desired, desiredSource, desiredError } = await readDesired({
      desiredPath,
      desiredUrl,
      desiredCachePath,
      fetchFn,
    }));
  } catch (error) {
    return {
      action: "refuse",
      reason: "desired_unreadable",
      error: error.message,
    };
  }

  let group;
  try {
    group = await readFile(groupPath, "utf8");
  } catch (error) {
    return {
      action: "refuse",
      reason: "group_unreadable",
      error: error.message,
    };
  }

  let currentImage = null;
  let failedImage = null;
  try {
    const current = JSON.parse(await readFile(currentPath, "utf8"));
    currentImage = current?.image ?? null;
    failedImage = current?.failedImage ?? null;
  } catch (error) {
    if (error.code !== "ENOENT") {
      return {
        action: "refuse",
        reason: "current_unreadable",
        error: error.message,
      };
    }
  }

  let decision = decideDeployment({ group, desired, currentImage });
  if (decision.action === "deploy" && decision.targetImage === failedImage) {
    decision = {
      action: "noop",
      reason: "failed_version_held",
      group: decision.group,
      targetImage: decision.targetImage,
      currentImage,
    };
  }
  return {
    ...decision,
    desiredSource,
    ...(desiredError ? { desiredError } : {}),
  };
}

export async function applyDecision(
  decision,
  currentPath,
  { deploy = deployContainer } = {},
) {
  if (decision.action !== "deploy") {
    return { applied: false };
  }
  try {
    await deploy({ image: decision.targetImage });
  } catch (deployError) {
    if (!decision.currentImage || decision.currentImage === decision.targetImage) {
      throw deployError;
    }
    try {
      await deploy({ image: decision.currentImage });
    } catch (rollbackError) {
      throw new Error(
        `deploiement en echec (${deployError.message}), ` +
          `rollback en echec (${rollbackError.message})`,
      );
    }
    await writeJsonAtomic(currentPath, {
      image: decision.currentImage,
      failedImage: decision.targetImage,
      failedAt: new Date().toISOString(),
    });
    return {
      applied: false,
      rolledBack: true,
      rollbackImage: decision.currentImage,
      deployError: deployError.message,
    };
  }
  await writeJsonAtomic(currentPath, { image: decision.targetImage });
  return { applied: true };
}

export async function reconcileOnce(paths = defaultPaths(), options = {}) {
  const decision = await runOnce(paths, options);
  let outcome;
  try {
    outcome = await applyDecision(decision, paths.currentPath, options);
  } catch (error) {
    return {
      ts: new Date().toISOString(),
      action: "refuse",
      reason: "apply_failed",
      error: error.message,
      decision,
    };
  }
  return { ts: new Date().toISOString(), ...decision, ...outcome };
}

export async function runLoop({
  intervalMs = Number(process.env.FLEET_INTERVAL_MS ?? 30000),
  paths = defaultPaths(),
  log = (entry) => console.log(JSON.stringify(entry)),
} = {}) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error("FLEET_INTERVAL_MS doit etre un nombre positif");
  }

  let stopped = false;
  let wakeUp;
  const stop = () => {
    stopped = true;
    wakeUp?.();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  log({ ts: new Date().toISOString(), event: "agent_started", intervalMs });
  try {
    while (!stopped) {
      log(await reconcileOnce(paths));
      if (stopped) break;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, intervalMs);
        wakeUp = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    log({ ts: new Date().toISOString(), event: "agent_stopped" });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.includes("--once")) {
    const result = await reconcileOnce();
    console.log(JSON.stringify(result, null, 2));
    if (result.action === "refuse") {
      process.exitCode = 2;
    }
  } else {
    await runLoop();
  }
}
