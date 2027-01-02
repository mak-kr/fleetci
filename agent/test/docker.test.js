import test from "node:test";
import assert from "node:assert/strict";
import { deployContainer } from "../src/docker.js";

function fakeDocker({ imagePresent = true } = {}) {
  const calls = [];
  const run = async (command, args) => {
    calls.push([command, ...args]);
    if (args[0] === "image") {
      if (!imagePresent) throw new Error("image absente");
      return "{}";
    }
    if (args[0] === "run") return "conteneur123";
    return "";
  };
  return { calls, run };
}

const healthOk = async () => ({ ok: true, text: async () => "{}" });

test("deployContainer lance le conteneur durci sans pull si image presente", async () => {
  const { calls, run } = fakeDocker();
  const result = await deployContainer({
    image: "ghcr.io/mak-kr/fleetci:abc123",
    publishHost: "192.0.2.10",
    run,
    fetchFn: healthOk,
  });
  assert.equal(result.containerId, "conteneur123");
  assert.equal(calls.some((call) => call[1] === "pull"), false);
  const runCall = calls.find((call) => call[1] === "run");
  assert.ok(runCall.includes("--read-only"));
  assert.ok(runCall.includes("no-new-privileges"));
  assert.ok(runCall.includes("192.0.2.10:3000:3000"));
  assert.equal(runCall.at(-1), "ghcr.io/mak-kr/fleetci:abc123");
});

test("deployContainer telecharge l'image absente avant de lancer", async () => {
  const { calls, run } = fakeDocker({ imagePresent: false });
  await deployContainer({
    image: "ghcr.io/mak-kr/fleetci:abc123",
    run,
    fetchFn: healthOk,
  });
  const pullIndex = calls.findIndex((call) => call[1] === "pull");
  const runIndex = calls.findIndex((call) => call[1] === "run");
  assert.ok(pullIndex >= 0 && pullIndex < runIndex);
});

test("deployContainer supprime le conteneur si health ne repond pas", async () => {
  const { calls, run } = fakeDocker();
  await assert.rejects(
    deployContainer({
      image: "ghcr.io/mak-kr/fleetci:abc123",
      run,
      fetchFn: async () => ({ ok: false, status: 503, text: async () => "" }),
      healthAttempts: 2,
      healthDelayMs: 1,
    }),
    /health check en echec/,
  );
  const removals = calls.filter(
    (call) => call[1] === "rm" && call.includes("fleet-app"),
  );
  assert.equal(removals.length, 2);
});
