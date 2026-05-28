#!/usr/bin/env sh
# Installed as <install-root>/bin/autohealer - runs the bundled CLI with system Node.js.
set -e

SOURCE="$0"
while [ -L "$SOURCE" ]; do
  SOURCE_DIR=$(CDPATH= cd -- "$(dirname -- "$SOURCE")" && pwd)
  TARGET=$(readlink "$SOURCE")
  case "$TARGET" in
    /*) SOURCE="$TARGET" ;;
    *) SOURCE="$SOURCE_DIR/$TARGET" ;;
  esac
done

INSTALL_ROOT=$(CDPATH= cd -- "$(dirname -- "$SOURCE")/.." && pwd)
CLI_ENTRY="$INSTALL_ROOT/dist/cli.js"

if [ ! -f "$CLI_ENTRY" ]; then
  echo "autohealer: missing $CLI_ENTRY" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "autohealer requires Node.js 20 or newer on your PATH." >&2
  echo "Install Node from https://nodejs.org/ then run autohealer again." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo "0")
if [ "$NODE_MAJOR" -lt 20 ] 2>/dev/null; then
  echo "autohealer requires Node.js 20 or newer (found $(node -v 2>/dev/null || echo unknown))." >&2
  exit 1
fi

REBUILD_SCRIPT="$INSTALL_ROOT/bin/rebuild-native-deps.sh"
if [ -x "$REBUILD_SCRIPT" ]; then
  "$REBUILD_SCRIPT" "$INSTALL_ROOT" --if-needed
elif [ -d "$INSTALL_ROOT/node_modules/better-sqlite3" ] && command -v npm >/dev/null 2>&1; then
  ABI_FILE="$INSTALL_ROOT/.native-modules-abi"
  CURRENT_ABI="$(node -p 'process.versions.modules' | tr -d '[:space:]')"
  NEEDS_REBUILD=1
  if BUNDLE_ROOT="$INSTALL_ROOT" node -e "
const { createRequire } = require('node:module');
const path = require('node:path');
const req = createRequire(path.join(process.env.BUNDLE_ROOT, 'package.json'));
try {
  const Database = req('better-sqlite3');
  const db = new Database(':memory:');
  db.close();
  process.exit(0);
} catch {
  process.exit(1);
}
" 2>/dev/null; then
    printf '%s\n' "$CURRENT_ABI" > "$ABI_FILE"
    NEEDS_REBUILD=0
  fi
  if [ "$NEEDS_REBUILD" -eq 1 ]; then
    printf '==> Rebuilding native modules for %s...\n' "$(node -v)" >&2
    (cd "$INSTALL_ROOT" && npm rebuild better-sqlite3 --silent)
    printf '%s\n' "$CURRENT_ABI" > "$ABI_FILE"
  fi
fi

exec node "$CLI_ENTRY" "$@"
