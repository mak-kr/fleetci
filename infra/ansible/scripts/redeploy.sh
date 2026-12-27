#!/usr/bin/env bash
# Mesure du déploiement réel. Les machines doivent déjà être accessibles en SSH.
# Exécuter sur des machines fraîches pour une mesure à froid.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# -ge 1 ]] || { echo "Usage: bash scripts/redeploy.sh inventory/hosts.local.yml [-K]"; exit 1; }
inventory="$1"; shift
umask 077
mkdir -p results
log="results/$(date -u +%Y%m%dT%H%M%SZ)-real"
mkdir "$log"
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
start=$(date +%s%N)
rc=0
ansible-playbook -i "$inventory" site.yml "$@" | tee "$log/ansible.log" || rc=$?
end=$(date +%s%N)
python3 - "$start" "$end" "$rc" <<'PY' | tee "$log/measurement.csv"
import sys
a,b,rc = map(int,sys.argv[1:])
print("elapsed_seconds,exit_code")
print(f"{(b-a)/1e9:.3f},{rc}")
PY
exit "$rc"
