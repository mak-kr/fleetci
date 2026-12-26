#!/usr/bin/env bash
# Supprime exclusivement les conteneurs identifiés du laboratoire.
set -euo pipefail
if docker info >/dev/null 2>&1; then D=(docker); else D=(sudo docker); fi
for name in fleetci-r2-canary fleetci-r2-stable1 fleetci-r2-stable2; do
  if [[ "$("${D[@]}" inspect -f '{{ index .Config.Labels "fleetci.role2.lab" }}' "$name" 2>/dev/null || true)" == true ]]; then
    "${D[@]}" rm -f "$name"
  fi
done
# Garder images, données/clé privées et logs pour tests suivants.
if sudo test -f /opt/fleetci-role2-lab-monitoring/compose.yml; then
  sudo docker compose --project-name fleetci-role2-lab-monitoring \
    -f /opt/fleetci-role2-lab-monitoring/compose.yml down
fi
