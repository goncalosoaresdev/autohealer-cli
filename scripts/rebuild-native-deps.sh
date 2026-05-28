#!/usr/bin/env sh
# Rebuild better-sqlite3 for the Node.js on PATH and record process.versions.modules.
# Usage: rebuild-native-deps.sh <bundle-root> [--if-needed]
set -e

BUNDLE_ROOT="${1:?bundle root required}"
IF_NEEDED=false
if [ "${2:-}" = "--if-needed" ]; then
  IF_NEEDED=true
fi

ABI_FILE="$BUNDLE_ROOT/.native-modules-abi"
SQLITE_DIR="$BUNDLE_ROOT/node_modules/better-sqlite3"

if [ ! -d "$SQLITE_DIR" ]; then
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "autohealer: Node.js is required." >&2
  exit 1
fi

CURRENT_ABI="$(node -p 'process.versions.modules' | tr -d '[:space:]')"

can_load_sqlite() {
  BUNDLE_ROOT="$BUNDLE_ROOT" node -e "
const { createRequire } = require('node:module');
const path = require('node:path');
const root = process.env.BUNDLE_ROOT;
const req = createRequire(path.join(root, 'package.json'));
try {
  const Database = req('better-sqlite3');
  const db = new Database(':memory:');
  db.close();
  process.exit(0);
} catch {
  process.exit(1);
}
" 2>/dev/null
}

write_abi_marker() {
  printf '%s\n' "$CURRENT_ABI" > "$ABI_FILE"
}

if [ "$IF_NEEDED" = "true" ] && can_load_sqlite; then
  write_abi_marker
  exit 0
fi

if ! command -v npm >/dev/null 2>&1; then
  if can_load_sqlite; then
    write_abi_marker
    exit 0
  fi
  echo "autohealer: npm is required to compile native modules for $(node -v)." >&2
  echo "Install Node.js from https://nodejs.org/ (includes npm), then run:" >&2
  echo "  cd \"$BUNDLE_ROOT\" && npm rebuild better-sqlite3" >&2
  exit 1
fi

printf '==> Rebuilding native modules for %s...\n' "$(node -v)" >&2
(cd "$BUNDLE_ROOT" && npm rebuild better-sqlite3 --silent)
if ! can_load_sqlite; then
  echo "autohealer: native module rebuild finished but better-sqlite3 still cannot load." >&2
  echo "Ensure C++ build tools are installed, then run:" >&2
  echo "  cd \"$BUNDLE_ROOT\" && npm rebuild better-sqlite3" >&2
  exit 1
fi
write_abi_marker
