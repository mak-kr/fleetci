import { readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decideDeployment } from "./decision.js";

function repoPath(name) {
  return fileURLToPath(new URL(`../../fleet/${name}`, import.meta.url));
}

function defaultPaths() {
  return {
    desiredPath: process.env.FLEET_DESIRED_PATH ?? repoPath("desired.json"),
    groupPath: process.env.FLEET_GROUP_PATH ?? "/etc/fleet/group",
    currentPath:
      process.env.FLEET_CURRENT_PATH ?? "/var/lib/fleet/current.json",
  };
}

export async function runOnce({
  desiredPath,
  groupPath,
  currentPath,
} = defaultPaths()) {
  let desired;
  try {
    desired = JSON.parse(await readFile(desiredPath, "utf8"));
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
  try {
    const current = JSON.parse(await readFile(currentPath, "utf8"));
    currentImage = current?.image ?? null;
  } catch (error) {
    if (error.code !== "ENOENT") {
      return {
        action: "refuse",
        reason: "current_unreadable",
        error: error.message,
      };
    }
  }

  return decideDeployment({ group, desired, currentImage });
}

export async function applySimulated(decision, currentPath) {
  if (decision.action !== "deploy") {
    return false;
  }
  const tmpPath = `${currentPath}.tmp`;
  const content = JSON.stringify({ image: decision.targetImage }, null, 2);
  await writeFile(tmpPath, `${content}\n`, "utf8");
  await rename(tmpPath, currentPath);
  return true;
}

export async function reconcileOnce(paths = defaultPaths()) {
  const decision = await runOnce(paths);
  let applied = false;
  try {
    applied = await applySimulated(decision, paths.currentPath);
  } catch (error) {
    return {
      ts: new Date().toISOString(),
      action: "refuse",
      reason: "apply_failed",
      error: error.message,
      decision,
    };
  }
  return { ts: new Date().toISOString(), ...decision, applied };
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
