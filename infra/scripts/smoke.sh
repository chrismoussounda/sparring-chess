#!/usr/bin/env bash
# Checks a running stack: smoke.sh https://localhost
set -euo pipefail

SITE="${1:?site URL}"
COMPOSE="${COMPOSE:-docker compose --env-file infra/.env.prod -f infra/docker-compose.prod.yml}"
get() { curl -ksS --max-time 20 "$@"; }
fail() { echo "FAILED: $1" >&2; exit 1; }

health="$(get "$SITE/api/health")"
echo "$health"
grep -q '"status":"ok"' <<< "$health" || fail 'API health'

headers="$(get -D - -o /dev/null "$SITE/")"
grep -qi 'cross-origin-opener-policy: same-origin' <<< "$headers" || fail 'COOP header'
grep -qi 'cross-origin-embedder-policy: require-corp' <<< "$headers" || fail 'COEP header'

page="$(get "$SITE/privacy")"
grep -q 'id="root"' <<< "$page" || fail 'app pages'
script="$(grep -oE '/assets/[^"]+\.js' <<< "$page" | head -1)"
[[ "$(get -o /dev/null -w '%{http_code}' "$SITE$script")" == 200 ]] || fail 'app script'
[[ "$(get -o /dev/null -w '%{http_code}' "$SITE/assets/missing.js")" == 404 ]] || fail 'missing file'
asset="$(get -D - -o /dev/null "$SITE$script")"
grep -qi 'cache-control: public.*immutable' <<< "$asset" || fail "asset caching: $asset"
grep -qi 'cache-control: no-cache' <<< "$headers" || fail 'page caching'

player="$(get -H 'content-type: application/json' -d '{"name":"Smoke","new":true}' "$SITE/api/players")"
grep -q '"token":"' <<< "$player" || fail 'new player'

$COMPOSE exec -T api node -e "
fetch(process.env.MAIA3_URL + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))
" || fail 'Maia-3'

# A worker that crashes at start is restarted, so running is not enough.
sleep 15
worker="$($COMPOSE ps -q worker)"
[[ "$(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$worker")" == 'running 0' ]] || fail 'worker'
echo 'Smoke test passed'
