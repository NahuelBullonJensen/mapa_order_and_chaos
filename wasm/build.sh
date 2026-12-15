#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
zig c++ -target wasm32-freestanding -O3 -nostdlib -fno-exceptions -fno-rtti \
  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all \
  -o "$SCRIPT_DIR/hat_engine.wasm" "$SCRIPT_DIR/hat_engine.cpp"

ls -lh "$SCRIPT_DIR/hat_engine.wasm"
