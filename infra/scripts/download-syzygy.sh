#!/usr/bin/env bash
# Syzygy 3-4-5 men tablebases (~940 MB) for Stockfish's SyzygyPath. Re-running resumes:
# files whose checksum already matches are kept.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${SYZYGY_DEST:-$ROOT/.engines/syzygy}"
BASE="${SYZYGY_MIRROR:-http://tablebase.sesse.net/syzygy/3-4-5}"
JOBS="${SYZYGY_JOBS:-4}"

md5() {
  if command -v md5sum >/dev/null; then md5sum "$1" | cut -d' ' -f1; else md5 -q "$1"; fi
}
export -f md5

mkdir -p "$DEST"
curl -fsSL "$BASE/checksum.md5" -o "$DEST/checksum.md5"
total="$(wc -l < "$DEST/checksum.md5" | tr -d ' ')"
echo "Downloading $total Syzygy files into $DEST"

fetch() {
  local sum="$1" name="$2"
  if [[ -f "$DEST/$name" && "$(md5 "$DEST/$name")" == "$sum" ]]; then return 0; fi
  curl -fsSL --retry 5 --retry-all-errors "$BASE/$name" -o "$DEST/$name.part" || { echo "Download failed: $name" >&2; return 1; }
  if [[ "$(md5 "$DEST/$name.part")" != "$sum" ]]; then
    rm -f "$DEST/$name.part"
    echo "Checksum mismatch: $name" >&2
    return 1
  fi
  mv "$DEST/$name.part" "$DEST/$name"
}
export -f fetch
export DEST BASE

awk '{ print $1, $2 }' "$DEST/checksum.md5" | xargs -P "$JOBS" -n 2 bash -c 'fetch "$0" "$1"'
echo "Installed $(ls "$DEST" | grep -c '\.rtb[wz]$') Syzygy files"
