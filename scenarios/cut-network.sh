#!/usr/bin/env bash
set -euo pipefail

NODE="${1:?usage : cut-network.sh <conteneur> [secondes]}"
DURATION="${2:-60}"
NETWORK="${NETWORK:-bridge}"

restore() {
  docker network connect "$NETWORK" "$NODE"
  echo "$(date +%T) réseau rétabli sur $NODE"
}

docker network disconnect "$NETWORK" "$NODE"
trap restore EXIT

echo "$(date +%T) réseau coupé sur $NODE pendant $DURATION s"
sleep "$DURATION"