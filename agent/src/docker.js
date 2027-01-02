import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function runCommand(command, args) {
  const { stdout } = await execFileAsync(command, args);
  return stdout.trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForHealth({
  url,
  attempts = 15,
  delayMs = 1000,
  fetchFn = fetch,
}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchFn(url, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        await response.text();
        return true;
      }
      lastError = new Error(`health a repondu ${response.status}`);
      await response.text();
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) await sleep(delayMs);
  }
  throw new Error(
    `health check en echec apres ${attempts} essais : ${lastError?.message}`,
  );
}

export async function deployContainer({
  image,
  containerName = process.env.FLEET_CONTAINER_NAME ?? "fleet-app",
  publishHost = process.env.FLEET_PUBLISH_HOST ?? "127.0.0.1",
  publishPort = Number(process.env.FLEET_APP_PORT ?? 3000),
  run = runCommand,
  fetchFn = fetch,
  healthAttempts = 15,
  healthDelayMs = 1000,
}) {
  let imagePresent = true;
  try {
    await run("docker", ["image", "inspect", image]);
  } catch {
    imagePresent = false;
  }
  if (!imagePresent) {
    await run("docker", ["pull", image]);
  }

  await run("docker", ["rm", "-f", containerName]).catch(() => "");

  const containerId = await run("docker", [
    "run",
    "-d",
    "--name",
    containerName,
    "--restart",
    "unless-stopped",
    "--read-only",
    "--tmpfs",
    "/tmp",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "-p",
    `${publishHost}:${publishPort}:3000`,
    image,
  ]);

  const healthHost = publishHost === "0.0.0.0" ? "127.0.0.1" : publishHost;
  try {
    await waitForHealth({
      url: `http://${healthHost}:${publishPort}/health`,
      attempts: healthAttempts,
      delayMs: healthDelayMs,
      fetchFn,
    });
  } catch (error) {
    await run("docker", ["rm", "-f", containerName]).catch(() => "");
    throw error;
  }

  return { containerId, image, containerName, publishHost, publishPort };
}
