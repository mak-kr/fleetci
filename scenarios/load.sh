#!/usr/bin/env bash
set -euo pipefail

if [ $# -eq 0 ]; then
  set -- http://localhost:3001 http://localhost:3002 http://localhost:3003
fi

echo "Trafic vers : $* (Ctrl+C pour arrêter)"

while true; do
  for url in "$@"; do
    curl -s -o /dev/null --max-time 2 "$url/" &
  done
  sleep 0.1
done