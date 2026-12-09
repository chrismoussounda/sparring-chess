#!/usr/bin/env bash
# Runs the images of a commit (the checked-out one by default): deploy.sh [tag]
# If they do not start, the images that ran before come back. The database is not rolled back.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="$ROOT/infra/.env.prod"
compose() { docker compose --env-file "$ENV_FILE" -f "$ROOT/infra/docker-compose.prod.yml" "$@"; }

exec 9> "$ROOT/infra/.deploy.lock"
flock -n 9 || { echo 'A deployment, backup or restore is running' >&2; exit 1; }

IMAGE_TAG="${1:-$(git -C "$ROOT" rev-parse HEAD)}"
export IMAGE_TAG
# Going back needs a tag that still names the old images.
[[ "$IMAGE_TAG" != latest ]] || { echo 'Give a commit, not latest' >&2; exit 1; }
image="$(compose config --images api)"
repository="${image%-api:*}"

# The last version that started: after an interrupted deployment the containers may be another one.
previous="$(sed -n 's/^IMAGE_TAG=//p' "$ENV_FILE")"
container="$(compose ps -aq api)"
if [[ -z "$previous" && -n "$container" ]]; then
  previous="$(docker inspect -f '{{.Config.Image}}' "$container")"
  previous="${previous##*:}"
fi

start() {
  # The worker comes last: it finishes its jobs before it stops, and the site must not wait for that.
  compose up -d --wait --wait-timeout 240 --remove-orphans web maia3 || return 1
  compose up -d --no-deps --force-recreate worker || return 1
  # The worker has no health check, and one that crashes at start is restarted.
  sleep 15
  [[ "$(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$(compose ps -aq worker)")" == 'running 0' ]]
}

compose --profile tools pull --policy missing
compose up -d --wait postgres redis
SPARRING_LOCKED=1 "$ROOT/infra/scripts/backup.sh"
compose --profile tools run --rm migrate

if ! start; then
  echo "FAILED: $IMAGE_TAG did not start" >&2
  compose logs --tail 50 web api worker maia3 >&2
  if [[ -n "$previous" ]]; then
    echo "Going back to $previous" >&2
    export IMAGE_TAG="$previous"
    start || echo "FAILED: $previous did not start either" >&2
  fi
  exit 1
fi

if grep -q '^IMAGE_TAG=' "$ENV_FILE"; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$IMAGE_TAG/" "$ENV_FILE"
else
  [[ -z "$(tail -c 1 "$ENV_FILE")" ]] || echo >> "$ENV_FILE"
  echo "IMAGE_TAG=$IMAGE_TAG" >> "$ENV_FILE"
fi

docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep "^$repository-" | grep -vE ":($IMAGE_TAG|${previous:-$IMAGE_TAG})\$" \
  | xargs -r docker rmi > /dev/null || true
echo "Running $IMAGE_TAG"
