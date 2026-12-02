#!/usr/bin/env bash
set -euo pipefail

STOCKFISH_VERSION="${STOCKFISH_VERSION:-sf_18}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="$ROOT/.engines"

cpu_has() {
  if [[ -r /proc/cpuinfo ]]; then
    grep -qw "$1" /proc/cpuinfo
  else
    sysctl -n machdep.cpu.features machdep.cpu.leaf7_features 2>/dev/null | tr 'A-Z' 'a-z' | grep -qw "$1"
  fi
}

windows=false
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    if cpu_has avx2; then build=ubuntu-x86-64-avx2
    elif cpu_has popcnt; then build=ubuntu-x86-64-sse41-popcnt
    else build=ubuntu-x86-64; fi ;;
  Linux-aarch64)
    if cpu_has asimddp; then build=android-armv8-dotprod; else build=android-armv8; fi ;;
  Darwin-arm64) build=macos-m1-apple-silicon ;;
  Darwin-x86_64)
    if cpu_has avx2; then build=macos-x86-64-avx2; else build=macos-x86-64-sse41-popcnt; fi ;;
  MINGW*-x86_64 | MSYS*-x86_64)
    windows=true
    # Git Bash has no /proc/cpuinfo; every x86-64 CPU sold since 2015 has AVX2.
    build="${STOCKFISH_BUILD:-windows-x86-64-avx2}" ;;
  *) echo "No Stockfish build for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$DEST"

echo "Downloading Stockfish $STOCKFISH_VERSION ($build)"
base="https://github.com/official-stockfish/Stockfish/releases/download/$STOCKFISH_VERSION"
if $windows; then
  curl -fsSL "$base/stockfish-$build.zip" -o "$tmp/stockfish.zip"
  unzip -q "$tmp/stockfish.zip" -d "$tmp"
  install -m 755 "$tmp/stockfish/stockfish-$build.exe" "$DEST/stockfish.exe"
  stockfish="$DEST/stockfish.exe"
else
  curl -fsSL "$base/stockfish-$build.tar" -o "$tmp/stockfish.tar"
  tar -xf "$tmp/stockfish.tar" -C "$tmp"
  install -m 755 "$tmp/stockfish/stockfish-$build" "$DEST/stockfish"
  stockfish="$DEST/stockfish"
fi
echo "Installed $("$stockfish" quit | head -1)"
