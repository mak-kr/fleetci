#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

VERSION="${1:?usage : canary.sh <version>}"
PROM="${PROM_URL:-http://localhost:9090}"

DURATION=120
MIN_RPS=1
MIN_CHECKS=6
MAX_ERRORS=0.05
MAX_P99=0.1

ask() {
  curl -fsS "$PROM/api/v1/query" --data-urlencode "query=$1" | jq -r '.data.result[0].value[1] // "0"'
}

above() {
  awk -v a="$1" -v b="$2" 'BEGIN { exit !(a > b) }'
}

cancel() {
  echo "ANNULER : $1"
  exit 1
}

canary="group=\"canary\",version=\"$VERSION\""
checks=0
end=$((SECONDS + DURATION))

echo "Observation de $VERSION pendant $DURATION s"

while [ "$SECONDS" -lt "$end" ]; do
  sleep 10
  rps=$(ask "sum(rate(app_requests_total{$canary}[1m]))")

  if ! above "$rps" "$MIN_RPS"; then
    [ "$checks" -gt 0 ] && cancel "le trafic a disparu"
    echo "en attente de trafic ($rps req/s)"
    continue
  fi

  up=$(ask 'min(up{group="canary"})')
  errors=$(ask "sum(rate(app_errors_total{$canary}[1m])) / sum(rate(app_requests_total{$canary}[1m]))")
  p99=$(ask "histogram_quantile(0.99, sum by (le) (rate(app_request_duration_seconds_bucket{$canary}[1m])))")
  echo "up=$up erreurs=$errors p99=$p99"

  [ "$up" = "1" ] || cancel "le canary ne répond plus"
  above "$errors" "$MAX_ERRORS" && cancel "trop d'erreurs"
  above "$p99" "$MAX_P99" && cancel "trop lent"
  checks=$((checks + 1))
done

[ "$checks" -ge "$MIN_CHECKS" ] || cancel "pas assez de mesures pour juger"
echo "PROMOUVOIR : $VERSION est saine"