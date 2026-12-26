const GROUPS = ["canary", "stable"];

function isValidImage(image) {
  if (typeof image !== "string") return false;
  if (image.trim() !== image || image.length === 0) return false;
  if (/\s/.test(image)) return false;

  if (image.includes("@sha256:")) {
    return /^.+@sha256:[a-f0-9]{64}$/.test(image);
  }

  const lastSlash = image.lastIndexOf("/");
  const lastColon = image.lastIndexOf(":");
  return lastColon > lastSlash + 1 && lastColon < image.length - 1;
}

export function decideDeployment({ group, desired, currentImage } = {}) {
  const normalizedGroup = typeof group === "string" ? group.trim() : "";

  if (!GROUPS.includes(normalizedGroup)) {
    return { action: "refuse", reason: "invalid_group" };
  }

  if (!desired || typeof desired !== "object" || Array.isArray(desired)) {
    return { action: "refuse", reason: "invalid_desired" };
  }

  const targetImage = desired[normalizedGroup];

  if (targetImage === undefined) {
    return {
      action: "refuse",
      reason: "missing_image_for_group",
      group: normalizedGroup,
    };
  }

  if (!isValidImage(targetImage)) {
    return {
      action: "refuse",
      reason: "invalid_image",
      group: normalizedGroup,
    };
  }

  if (
    currentImage !== null &&
    currentImage !== undefined &&
    typeof currentImage !== "string"
  ) {
    return {
      action: "refuse",
      reason: "invalid_current_image",
      group: normalizedGroup,
      targetImage,
    };
  }

  const current =
    typeof currentImage === "string" ? currentImage.trim() : "";

  if (current === targetImage) {
    return {
      action: "noop",
      reason: "already_up_to_date",
      group: normalizedGroup,
      targetImage,
      currentImage: current,
    };
  }

  return {
    action: "deploy",
    reason: current ? "new_image_available" : "no_current_image",
    group: normalizedGroup,
    targetImage,
    currentImage: current || null,
  };
}
