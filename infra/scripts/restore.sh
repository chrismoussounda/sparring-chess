#!/usr/bin/env bash
# Replaces the database with a backup: restore.sh infra/backups/sparring-….dump
# The replaced database stays as sparring_before_restore until the next restore.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
FILE="${1:?backup file}"
[[ -r "$FILE" ]] || { echo "Cannot read $FILE" >&2; exit 1; }
compose() { docker compose --env-file "$ROOT/infra/.env.prod" -f "$ROOT/infra/docker-compose.prod.yml" "$@"; }
psql() { compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U sparring -d postgres "$@"; }

exec 9> "$ROOT/infra/.deploy.lock"
flock -n 9 || { echo 'A deployment, backup or restore is running' >&2; exit 1; }

compose up -d --wait postgres
psql -c 'DROP DATABASE IF EXISTS sparring_restore' -c 'CREATE DATABASE sparring_restore'
compose exec -T postgres pg_restore -U sparring -d sparring_restore --exit-on-error < "$FILE"

# On a new server nothing is deployed yet.
deployed="$(compose ps -aq api worker)"
if [[ -n "$deployed" ]]; then
  trap 'compose start api worker' EXIT
  compose stop api worker
fi
psql -c 'DROP DATABASE IF EXISTS sparring_before_restore'
psql -c 'ALTER DATABASE sparring RENAME TO sparring_before_restore; ALTER DATABASE sparring_restore RENAME TO sparring'
if [[ -n "$deployed" ]]; then
  compose --profile tools run --rm migrate
fi
echo "Restored $FILE"
