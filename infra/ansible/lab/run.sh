#!/usr/bin/env bash
# À exécuter dans Linux, depuis une copie locale du dossier Ansible.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
umask 077
STATE="${XDG_STATE_HOME:-$HOME/.local/state}/fleetci-role2-lab"
mkdir -p "$STATE" "$ROOT/results"
chmod 700 "$STATE" "$ROOT/results"
LOG="$ROOT/results/$(date -u +%Y%m%dT%H%M%SZ)-lab"
mkdir -p "$LOG"
export ANSIBLE_CONFIG="$ROOT/ansible.cfg"
if docker info >/dev/null 2>&1; then D=(docker); else D=(sudo docker); sudo -v; fi
command -v ansible-playbook >/dev/null || { echo "Activez fleetci-venv."; exit 1; }
arm="${FLEET_LAB_ARM64:-1}"
[[ "$arm" == 0 || "$arm" == 1 ]] || { echo "FLEET_LAB_ARM64: 0 ou 1"; exit 1; }

# Jamais écraser un conteneur préexistant.
names=(fleetci-r2-canary fleetci-r2-stable1 fleetci-r2-stable2)
for name in "${names[@]}"; do
  if "${D[@]}" container inspect "$name" >/dev/null 2>&1; then
    echo "$name existe déjà ; utilisez bash lab/cleanup.sh avant un nouveau test."
    exit 1
  fi
done

# Clé SSH dédiée exclusivement aux conteneurs locaux, stockée hors du repo.
[[ -f "$STATE/lab-ssh" ]] || ssh-keygen -q -t ed25519 -N '' -C fleetci-role2-local -f "$STATE/lab-ssh"
# Fixture publique uniquement. Ne jamais utiliser pour vérifier en production.
if [[ ! -f "$STATE/mock-cosign.pub" ]]; then
  openssl ecparam -name prime256v1 -genkey -noout | openssl pkey -pubout > "$STATE/mock-cosign.pub"
fi
if [[ ! -f "$STATE/monitor.env" ]]; then
  printf 'GF_SECURITY_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > "$STATE/monitor.env"
fi

cp lab/Dockerfile "$STATE/Dockerfile"
cp "$STATE/lab-ssh.pub" "$STATE/lab-user.pub"
mkdir -p "$STATE/context"
cp "$STATE/Dockerfile" "$STATE/lab-user.pub" "$STATE/context/"
echo "=== Construction des images SSH du laboratoire ==="
start=$SECONDS
"${D[@]}" build --platform linux/amd64 -t fleetci-r2-ssh:amd64 "$STATE/context"
if [[ "$arm" == 1 ]]; then
  "${D[@]}" build --platform linux/arm64 -t fleetci-r2-ssh:arm64 "$STATE/context"
fi
echo "build_seconds=$((SECONDS-start))" | tee "$LOG/build-time.txt"
: > "$STATE/known_hosts"
echo "=== Création des trois conteneurs ==="
for i in 0 1 2; do
  name="${names[$i]}"
  platform=amd64
  [[ "$i" == 2 && "$arm" == 1 ]] && platform=arm64
  port=$((22221+i))
  "${D[@]}" run -d --platform "linux/$platform" --name "$name" --label fleetci.role2.lab=true \
    -p "127.0.0.1:$port:22" "fleetci-r2-ssh:$platform" >/dev/null
  echo "$name : $( "${D[@]}" exec "$name" uname -m )"
  for attempt in $(seq 1 40); do
    if key=$("${D[@]}" exec "$name" cat /etc/ssh/ssh_host_ed25519_key.pub 2>/dev/null) && [[ -n "$key" ]]; then
      printf '[127.0.0.1]:%s %s\n' "$port" "$key" >> "$STATE/known_hosts"
      break
    fi
    sleep 1
  done
  [[ -n "${key:-}" ]] || { echo "Clé hôte SSH indisponible : $name"; exit 1; }
  unset key
done
# YAML généré hors Git ; JSON est aussi un format YAML valide.
python3 - "$STATE" <<'PY'
import json, sys
from pathlib import Path
p = Path(sys.argv[1])
argv = f"-o UserKnownHostsFile={p/'known_hosts'} -o StrictHostKeyChecking=yes -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no -o IdentitiesOnly=yes"
hosts = {}
for i, name in enumerate(["edge-canary","edge-stable-1","edge-stable-2"]):
    hosts[name] = {"ansible_host":"127.0.0.1", "ansible_port":22221+i, "fleet_group":"canary" if i==0 else "stable"}
data={"all":{"vars":{
    "ansible_user":"fleetadmin","ansible_python_interpreter":"/usr/bin/python3",
    "ansible_ssh_private_key_file":str(p/"lab-ssh"),
    "ansible_ssh_common_args":argv,"fleet_cosign_public_key":str(p/"mock-cosign.pub")
},"children":{"edge":{"hosts":hosts}}}}
(p/"inventory.yml").write_text(json.dumps(data,indent=2)+"\n")
PY
inv="$STATE/inventory.yml"
echo "=== Validation syntaxique ==="
for play in site.yml lab.yml verify-lab.yml monitor-lab.yml; do
  ansible-playbook -i "$inv" "$play" --syntax-check
done

echo "=== Connexion SSH ==="
ansible -i "$inv" edge -m ping | tee "$LOG/ping.txt"

run_timed() {
  local name="$1" play="$2"; shift 2
  local t0 t1
  t0=$(date +%s%N)
  ansible-playbook -i "$inv" "$play" "$@" | tee "$LOG/$name.log"
  t1=$(date +%s%N)
  python3 -c 'import sys; print(f"{sys.argv[1]}_seconds={(int(sys.argv[3])-int(sys.argv[2]))/1e9:.3f}")' "$name" "$t0" "$t1" | tee -a "$LOG/times.txt"
}
echo "=== Provisionnement initial (labo, pas des VM vierges) ==="
run_timed first lab.yml
ansible-playbook -i "$inv" verify-lab.yml | tee "$LOG/verify-first.log"
for name in "${names[@]}"; do
  "${D[@]}" exec "$name" sha256sum /etc/fleet/secrets.env >> "$LOG/.secret-hashes-before"
done
echo "=== Vérification d'idempotence ==="
run_timed second lab.yml
ansible-playbook -i "$inv" verify-lab.yml | tee "$LOG/verify-second.log"
for name in "${names[@]}"; do
  "${D[@]}" exec "$name" sha256sum /etc/fleet/secrets.env >> "$LOG/.secret-hashes-after"
done
cmp -s "$LOG/.secret-hashes-before" "$LOG/.secret-hashes-after" || { echo "ERREUR: secrets modifiés"; exit 1; }
rm "$LOG/.secret-hashes-before" "$LOG/.secret-hashes-after"
python3 - "$LOG/second.log" <<'PY'
import re,sys
s=open(sys.argv[1]).read()
lines=re.findall(r'(?m)^edge-\S+\s+:\s+ok=\d+\s+changed=(\d+)\s+unreachable=(\d+)\s+failed=(\d+)',s)
assert len(lines)==3 and all(tuple(map(int,x))==(0,0,0) for x in lines), "Idempotence non validée"
print("OK : 3 nœuds, changed=0, unreachable=0, failed=0")
PY

if [[ "${FLEET_LAB_MONITORING:-1}" == 1 ]]; then
  echo "=== Monitoring de test (sudo peut demander votre mot de passe Ubuntu) ==="
  run_timed monitoring monitor-lab.yml -K -e "fleet_monitoring_env_source=$STATE/monitor.env"
fi
echo "=== SUCCÈS DES TESTS ACTIVÉS ==="
cat "$LOG/times.txt"
echo "Logs privés : $LOG"
echo "Le labo ne teste ni l'agent réel, ni la signature d'une image, ni UFW/DOCKER-USER/systemd sur les nœuds."
