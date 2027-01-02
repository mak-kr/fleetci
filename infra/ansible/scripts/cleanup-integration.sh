#!/usr/bin/env bash
# Arrêt de cette stack uniquement ; conserve les images et volumes.
set -euo pipefail
if sudo test -f /opt/fleetci-role2-integration-monitoring/compose.yml; then
  sudo docker compose --project-name fleetci-role2-integration-monitoring \
    -f /opt/fleetci-role2-integration-monitoring/compose.yml down
fi
