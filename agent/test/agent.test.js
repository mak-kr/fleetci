import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reconcileOnce } from "../src/agent.js";

async function makeNode({ desired, group = "canary", current }) {
  const dir = await mkdtemp(join(tmpdir(), "fleet-agent-"));
  const paths = {
    desiredPath: join(dir, "desired.json"),
    groupPath: join(dir, "group"),
    currentPath: join(dir, "current.json"),
    desiredCachePath: join(dir, "desired-cache.json"),
  };
  await writeFile(paths.desiredPath, desired, "utf8");
  await writeFile(paths.groupPath, group, "utf8");
  if (current !== undefined) {
    await writeFile(paths.currentPath, current, "utf8");
  }
  return paths;
}

const DESIRED = JSON.stringify({
  canary: "ghcr.io/exemple/fleet-app:nouvelle",
  stable: "ghcr.io/exemple/fleet-app:ancienne",
});

test("reconcileOnce deploie et met a jour current.json", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:ancienne" }),
  });
  const deployed = [];
  const result = await reconcileOnce(paths, {
    deploy: async ({ image }) => deployed.push(image),
  });
  assert.equal(result.action, "deploy");
  assert.equal(result.applied, true);
  assert.deepEqual(deployed, ["ghcr.io/exemple/fleet-app:nouvelle"]);
  const current = JSON.parse(await readFile(paths.currentPath, "utf8"));
  assert.equal(current.image, "ghcr.io/exemple/fleet-app:nouvelle");
});

test("reconcileOnce ne refait rien quand c'est deja a jour", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:nouvelle" }),
  });
  const deployed = [];
  const result = await reconcileOnce(paths, {
    deploy: async ({ image }) => deployed.push(image),
  });
  assert.equal(result.action, "noop");
  assert.deepEqual(deployed, []);
  assert.equal(result.applied, false);
});

test("reconcileOnce refuse un desired casse sans toucher current.json", async () => {
  const paths = await makeNode({
    desired: "{ casse",
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:ancienne" }),
  });
  const result = await reconcileOnce(paths);
  assert.equal(result.action, "refuse");
  assert.equal(result.reason, "desired_unreadable");
  assert.equal(result.applied, false);
  const current = JSON.parse(await readFile(paths.currentPath, "utf8"));
  assert.equal(current.image, "ghcr.io/exemple/fleet-app:ancienne");
});


test("reconcileOnce lit desired par URL et garde une copie locale", async () => {
  const paths = await makeNode({ desired: "{}", current: undefined });
  const deployed = [];
  const result = await reconcileOnce(
    { ...paths, desiredUrl: "https://exemple.test/desired.json" },
    {
      deploy: async ({ image }) => deployed.push(image),
      fetchFn: async () => ({
        ok: true,
        json: async () => JSON.parse(DESIRED),
      }),
    },
  );
  assert.equal(result.action, "deploy");
  assert.equal(result.desiredSource, "url");
  const cache = JSON.parse(await readFile(paths.desiredCachePath, "utf8"));
  assert.equal(cache.canary, "ghcr.io/exemple/fleet-app:nouvelle");
});

test("reconcileOnce hors ligne relit la copie locale", async () => {
  const paths = await makeNode({ desired: "{}", current: undefined });
  await writeFile(paths.desiredCachePath, DESIRED, "utf8");
  const deployed = [];
  const result = await reconcileOnce(
    { ...paths, desiredUrl: "https://exemple.test/desired.json" },
    {
      deploy: async ({ image }) => deployed.push(image),
      fetchFn: async () => {
        throw new Error("reseau coupe");
      },
    },
  );
  assert.equal(result.action, "deploy");
  assert.equal(result.desiredSource, "cache");
  assert.match(result.desiredError, /reseau coupe/);
  assert.deepEqual(deployed, ["ghcr.io/exemple/fleet-app:nouvelle"]);
});

test("reconcileOnce revient a l'ancienne version si la nouvelle casse", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:ancienne" }),
  });
  const deployed = [];
  const result = await reconcileOnce(paths, {
    deploy: async ({ image }) => {
      deployed.push(image);
      if (image.endsWith(":nouvelle")) {
        throw new Error("health check en echec");
      }
    },
  });
  assert.equal(result.action, "deploy");
  assert.equal(result.applied, false);
  assert.equal(result.rolledBack, true);
  assert.equal(result.rollbackImage, "ghcr.io/exemple/fleet-app:ancienne");
  assert.deepEqual(deployed, [
    "ghcr.io/exemple/fleet-app:nouvelle",
    "ghcr.io/exemple/fleet-app:ancienne",
  ]);
  const current = JSON.parse(await readFile(paths.currentPath, "utf8"));
  assert.equal(current.image, "ghcr.io/exemple/fleet-app:ancienne");
  assert.equal(current.failedImage, "ghcr.io/exemple/fleet-app:nouvelle");
});

test("reconcileOnce ne reessaie pas une version deja cassee", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({
      image: "ghcr.io/exemple/fleet-app:ancienne",
      failedImage: "ghcr.io/exemple/fleet-app:nouvelle",
    }),
  });
  const deployed = [];
  const result = await reconcileOnce(paths, {
    deploy: async ({ image }) => deployed.push(image),
  });
  assert.equal(result.action, "noop");
  assert.equal(result.reason, "failed_version_held");
  assert.deepEqual(deployed, []);
});

test("reconcileOnce refuse si le rollback casse aussi", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:ancienne" }),
  });
  const result = await reconcileOnce(paths, {
    deploy: async () => {
      throw new Error("docker en panne");
    },
  });
  assert.equal(result.action, "refuse");
  assert.equal(result.reason, "apply_failed");
  assert.match(result.error, /rollback en echec/);
});

test("reconcileOnce refuse un premier deploiement casse sans ancienne version", async () => {
  const paths = await makeNode({ desired: DESIRED, current: undefined });
  const result = await reconcileOnce(paths, {
    deploy: async () => {
      throw new Error("health check en echec");
    },
  });
  assert.equal(result.action, "refuse");
  assert.equal(result.reason, "apply_failed");
});
