#!/usr/bin/env bash
set -euo pipefail

IMAGE="${1:?usage : rollout.sh <image>}"
VERSION="${IMAGE##*:}"
DESIRED="${DESIRED:-fleet/desired.json}"

write() {
  jq -n --arg canary "$1" --arg stable "$2" '{canary: $canary, stable: $stable}' > "$DESIRED.tmp"
  mv "$DESIRED.tmp" "$DESIRED"
  echo "desired.json : canary=$1 stable=$2"
}

old=$(jq -r .stable "$DESIRED")
write "$IMAGE" "$old"

if "$(dirname "$0")/canary.sh" "$VERSION"; then
  write "$IMAGE" "$IMAGE"
else
  write "$old" "$old"
  exit 1
fi