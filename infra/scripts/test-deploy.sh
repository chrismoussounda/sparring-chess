#!/usr/bin/env bash
# Checks the deploy, backup and restore scripts on a running stack. Test stacks only: it deletes data.
set -euo pipefail
# The tag comes from .env.prod, as on a server.
unset IMAGE_TAG

cd "$(dirname "$0")/../.."
grep -qx 'SITE_ADDRESS=localhost' infra/.env.prod || { echo 'Only for a localhost test stack' >&2; exit 1; }
SITE="${1:?site URL}"
compose() { docker compose --env-file infra/.env.prod -f infra/docker-compose.prod.yml "$@"; }
psql() { compose exec -T postgres psql -qtA -v ON_ERROR_STOP=1 -U sparring -d sparring "$@"; }
fail() { echo "FAILED: $1" >&2; exit 1; }
api_image() { docker inspect -f '{{.Config.Image}}' "$(compose ps -q api)"; }

current="$(api_image)"
repository="${current%-api:*}"
for name in web api worker migrate maia3; do
  docker tag "$repository-$name:${current##*:}" "$repository-$name:next"
done

infra/scripts/deploy.sh next
[[ "$(api_image)" == "$repository-api:next" ]] || fail 'deployed image'
grep -qx 'IMAGE_TAG=next' infra/.env.prod || fail 'saved tag'

for name in api worker; do
  printf 'FROM %s\nCMD ["false"]\n' "$repository-$name:next" | docker build -q -t "$repository-$name:broken" -
  for other in web api worker migrate maia3; do
    [[ "$other" == "$name" ]] || docker tag "$repository-$other:next" "$repository-$other:broken"
  done
  if infra/scripts/deploy.sh broken; then fail "broken $name was deployed"; fi
  [[ "$(api_image)" == "$repository-api:next" ]] || fail "back after a broken $name"
  grep -qx 'IMAGE_TAG=next' infra/.env.prod || fail 'tag after a failure'
done

players="$(psql -c 'SELECT count(*) FROM players')"
(( players > 0 )) || fail 'no player to back up'
backup="$(infra/scripts/backup.sh)"
psql -c 'TRUNCATE players CASCADE' -c 'CREATE TABLE after_backup ()'
echo 'not a backup' > /tmp/bad.dump
if infra/scripts/restore.sh /tmp/bad.dump; then fail 'bad backup was restored'; fi
[[ "$(psql -c "SELECT to_regclass('after_backup')")" == after_backup ]] || fail 'database after a bad backup'
infra/scripts/restore.sh "$backup"
[[ "$(psql -c 'SELECT count(*) FROM players')" == "$players" ]] || fail 'restored players'
[[ -z "$(psql -c "SELECT to_regclass('after_backup')")" ]] || fail 'restored tables'

curl -ksSf --retry 20 --retry-delay 3 --retry-all-errors -o /dev/null "$SITE/api/health"
bash infra/scripts/smoke.sh "$SITE"
echo 'Deploy test passed'
