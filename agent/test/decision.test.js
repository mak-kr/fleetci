import test from "node:test";
import assert from "node:assert/strict";
import { decideDeployment } from "../src/decision.js";

const desired = {
  canary: "ghcr.io/exemple/fleet-app:nouvelle",
  stable: "ghcr.io/exemple/fleet-app:ancienne",
};

test("canary deploie la nouvelle image", () => {
  const decision = decideDeployment({
    group: "canary",
    desired,
    currentImage: "ghcr.io/exemple/fleet-app:ancienne",
  });

  assert.equal(decision.action, "deploy");
  assert.equal(decision.reason, "new_image_available");
  assert.equal(decision.targetImage, desired.canary);
});

test("stable deja a jour ne fait rien", () => {
  const decision = decideDeployment({
    group: "stable",
    desired,
    currentImage: "ghcr.io/exemple/fleet-app:ancienne",
  });

  assert.equal(decision.action, "noop");
  assert.equal(decision.reason, "already_up_to_date");
});

test("noeud sans image deploie la version voulue", () => {
  const decision = decideDeployment({
    group: "canary\n",
    desired,
    currentImage: null,
  });

  assert.equal(decision.action, "deploy");
  assert.equal(decision.reason, "no_current_image");
});

test("groupe inconnu est refuse", () => {
  const decision = decideDeployment({
    group: "beta",
    desired,
    currentImage: null,
  });

  assert.equal(decision.action, "refuse");
  assert.equal(decision.reason, "invalid_group");
});

test("image absente pour le groupe est refusee", () => {
  const decision = decideDeployment({
    group: "canary",
    desired: { stable: desired.stable },
    currentImage: null,
  });

  assert.equal(decision.action, "refuse");
  assert.equal(decision.reason, "missing_image_for_group");
});

test("image mal formee est refusee", () => {
  const decision = decideDeployment({
    group: "canary",
    desired: { canary: "image sans tag", stable: desired.stable },
    currentImage: null,
  });

  assert.equal(decision.action, "refuse");
  assert.equal(decision.reason, "invalid_image");
});

test("desired invalide est refuse", () => {
  const decision = decideDeployment({
    group: "canary",
    desired: null,
    currentImage: null,
  });

  assert.equal(decision.action, "refuse");
  assert.equal(decision.reason, "invalid_desired");
});
