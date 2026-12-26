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
  const result = await reconcileOnce(paths);
  assert.equal(result.action, "deploy");
  assert.equal(result.applied, true);
  const current = JSON.parse(await readFile(paths.currentPath, "utf8"));
  assert.equal(current.image, "ghcr.io/exemple/fleet-app:nouvelle");
});

test("reconcileOnce ne refait rien quand c'est deja a jour", async () => {
  const paths = await makeNode({
    desired: DESIRED,
    current: JSON.stringify({ image: "ghcr.io/exemple/fleet-app:nouvelle" }),
  });
  const result = await reconcileOnce(paths);
  assert.equal(result.action, "noop");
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
