#!/bin/bash
set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BINARY="$ROOT_DIR/build/src/probe_hid/kiosk-lens"

if [ -x "$BINARY" ]; then
  "$BINARY" "$@"
else
  echo "Build first (cmake -S . -B build && cmake --build build)"
fi
