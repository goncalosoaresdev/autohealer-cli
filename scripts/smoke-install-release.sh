#!/usr/bin/env bash
# Smoke-test the install script against locally generated release artifacts.
set -euo pipefail

VERSION="${1:?Usage: smoke-install-release.sh <version> <platform> <arch> [artifacts-dir]}"
PLATFORM="${2:?}"
ARCH="${3:?}"
ARTIFACTS_DIR="${4:-release-artifacts}"

if [ "$PLATFORM" = "win32" ]; then
  echo "Skipping install smoke test for native Windows installer."
  exit 0
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION_TAG="v${VERSION#v}"
VERSION_PLAIN="${VERSION#v}"
TMP_ROOT="$(mktemp -d)"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -rf "$TMP_ROOT"
}

trap cleanup EXIT

mkdir -p "$TMP_ROOT/releases/$VERSION_TAG" "$TMP_ROOT/home"
cp "$ARTIFACTS_DIR/autohealer-${VERSION_PLAIN}-${PLATFORM}-${ARCH}.tar.gz" "$TMP_ROOT/releases/$VERSION_TAG/"
cp "$ARTIFACTS_DIR/autohealer-${VERSION_PLAIN}-${PLATFORM}-${ARCH}.tar.gz.sha256" "$TMP_ROOT/releases/$VERSION_TAG/"
cp "$ARTIFACTS_DIR/autohealer-${VERSION_PLAIN}-${PLATFORM}-${ARCH}.tar.gz.sha256.sig" "$TMP_ROOT/releases/$VERSION_TAG/"
printf '%s\n' "$VERSION_TAG" > "$TMP_ROOT/releases/latest.txt"

PORT_FILE="$TMP_ROOT/server-port"

node -e "
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[1];
const portFile = process.argv[2];
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  const file = path.normalize(path.join(root, pathname));
  if (!file.startsWith(root)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200);
    res.end(data);
  });
});
server.listen(0, '127.0.0.1', () => {
  fs.writeFileSync(portFile, String(server.address().port));
});
" "$TMP_ROOT/releases" "$PORT_FILE" &
SERVER_PID="$!"

for _ in 1 2 3 4 5; do
  if [ -s "$PORT_FILE" ]; then
    break
  fi
  sleep 1
done

[ -s "$PORT_FILE" ] || {
  echo "error: local release test server did not start" >&2
  exit 1
}

PORT="$(cat "$PORT_FILE")"

for _ in 1 2 3 4 5; do
  if curl -fsS "http://127.0.0.1:${PORT}/latest.txt" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if [ -n "${AUTOHEALER_RELEASE_PUBLIC_KEY_PEM:-}" ]; then
  HOME="$TMP_ROOT/home" \
  AUTOHEALER_DEV_MODE=1 \
  AUTOHEALER_RELEASE_PUBLIC_KEY_PEM="$AUTOHEALER_RELEASE_PUBLIC_KEY_PEM" \
  AUTOHEALER_DOWNLOAD_BASE_URL="http://127.0.0.1:${PORT}" \
  bash "$ROOT/scripts/install.sh"
else
  HOME="$TMP_ROOT/home" \
  AUTOHEALER_DOWNLOAD_BASE_URL="http://127.0.0.1:${PORT}" \
  bash "$ROOT/scripts/install.sh"
fi

installed_version="$(HOME="$TMP_ROOT/home" PATH="$TMP_ROOT/home/.autohealer/bin:$PATH" autohealer --version)"
if [ "$installed_version" != "$VERSION_PLAIN" ]; then
  echo "error: installed autohealer version mismatch: expected $VERSION_PLAIN, got $installed_version" >&2
  exit 1
fi

HOME="$TMP_ROOT/home" PATH="$TMP_ROOT/home/.autohealer/bin:$PATH" autohealer --help >/dev/null

ABI_MARKER="$TMP_ROOT/home/.autohealer/install/current/.native-modules-abi"
if [ ! -f "$ABI_MARKER" ]; then
  echo "error: native module ABI marker missing after install: $ABI_MARKER" >&2
  exit 1
fi

printf 'Smoke-installed Autohealer %s for %s-%s\n' "$VERSION_TAG" "$PLATFORM" "$ARCH"
