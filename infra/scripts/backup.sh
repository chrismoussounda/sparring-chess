#!/usr/bin/env bash
# Saves the database to BACKUP_DIR and deletes backups older than BACKUP_KEEP_DAYS.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${BACKUP_DIR:-$ROOT/infra/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
compose() { docker compose --env-file "$ROOT/infra/.env.prod" -f "$ROOT/infra/docker-compose.prod.yml" "$@"; }

if [[ -z "${SPARRING_LOCKED:-}" ]]; then
  exec 9> "$ROOT/infra/.deploy.lock"
  flock -w 1800 9 || { echo 'A deployment or restore is still running' >&2; exit 1; }
fi

mkdir -p "$DEST"
file="$DEST/sparring-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.part"' EXIT
compose exec -T postgres pg_dump -U sparring -Fc sparring > "$file.part"
compose exec -T postgres pg_restore --list < "$file.part" > /dev/null
mv "$file.part" "$file"
find "$DEST" -name 'sparring-*.dump' -mtime "+$KEEP_DAYS" -delete
echo "$file"
