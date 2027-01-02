#!/usr/bin/env bash
# Tests ciblés, sans réactiver les anciens conteneurs ni modifier QEMU.
set -euo pipefail
cd "$(dirname "$0")/.."
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
python tests/test_static.py
for play in site.yml lab.yml integration-test.yml monitor-integration-lab.yml; do
  ansible-playbook -i inventory/hosts.example.yml "$play" --syntax-check
done
ansible-playbook -i inventory/hosts.example.yml integration-test.yml
# Optionnel : véritable stack du rôle 4, extraite d'une branche de travail.
if [[ $# -gt 0 ]]; then
  source_dir="$(realpath "$1")"
  test -f "$source_dir/compose.yml"
  state="${XDG_STATE_HOME:-$HOME/.local/state}/fleetci-role2-lab"
  umask 077
  mkdir -p "$state"
  if [[ ! -f "$state/monitor.env" ]]; then
    printf 'GF_SECURITY_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > "$state/monitor.env"
  fi
  # Les chemins et le secret restent hors Git. Les IP de test sont fictives.
  ansible-playbook -i inventory/hosts.example.yml monitor-integration-lab.yml -K \
    -e "fleet_monitoring_source=$source_dir" \
    -e "fleet_monitoring_env_source=$state/monitor.env"
fi
