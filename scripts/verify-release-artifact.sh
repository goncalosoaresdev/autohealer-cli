#!/usr/bin/env bash
# Verify a packaged release artifact before it can be uploaded.
set -euo pipefail

VERSION="${1:?Usage: verify-release-artifact.sh <version> <platform> <arch> [artifacts-dir]}"
PLATFORM="${2:?}"
ARCH="${3:?}"
ARTIFACTS_DIR="${4:-release-artifacts}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION_PLAIN="${VERSION#v}"
BASENAME="autohealer-${VERSION_PLAIN}-${PLATFORM}-${ARCH}"

if [ "$PLATFORM" = "win32" ]; then
  ARCHIVE_PATH="$ARTIFACTS_DIR/${BASENAME}.zip"
else
  ARCHIVE_PATH="$ARTIFACTS_DIR/${BASENAME}.tar.gz"
fi

CHECKSUM_PATH="${ARCHIVE_PATH}.sha256"
SIGNATURE_PATH="${ARCHIVE_PATH}.sha256.sig"

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

[ -f "$ARCHIVE_PATH" ] || die "missing archive: $ARCHIVE_PATH"
[ -f "$CHECKSUM_PATH" ] || die "missing checksum: $CHECKSUM_PATH"
[ -f "$SIGNATURE_PATH" ] || die "missing checksum signature: $SIGNATURE_PATH"

expected="$(awk '{print $1}' < "$CHECKSUM_PATH" | tr -d '[:space:]')"
case "$expected" in
  [A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9]) ;;
  *) die "invalid checksum format for $ARCHIVE_PATH" ;;
esac

if command -v shasum >/dev/null 2>&1; then
  actual="$(shasum -a 256 "$ARCHIVE_PATH" | awk '{print $1}')"
elif command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$ARCHIVE_PATH" | awk '{print $1}')"
else
  die "missing shasum or sha256sum"
fi

[ "$expected" = "$actual" ] || die "checksum mismatch for $ARCHIVE_PATH"

PUBLIC_KEY_PATH="$ROOT/autohealer-release-public-key.pem"
if [ -z "${AUTOHEALER_RELEASE_PUBLIC_KEY_PEM:-}" ]; then
  [ -f "$PUBLIC_KEY_PATH" ] || die "missing public key: $PUBLIC_KEY_PATH"
  AUTOHEALER_RELEASE_PUBLIC_KEY_PEM="$(cat "$PUBLIC_KEY_PATH")"
fi

RELEASE_PUBLIC_KEY_PEM="$AUTOHEALER_RELEASE_PUBLIC_KEY_PEM" CHECKSUM_PATH="$CHECKSUM_PATH" SIGNATURE_PATH="$SIGNATURE_PATH" node --input-type=module -e '
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const publicKey = createPublicKey(process.env.RELEASE_PUBLIC_KEY_PEM);
const checksum = readFileSync(process.env.CHECKSUM_PATH, "utf8");
const signature = Buffer.from(readFileSync(process.env.SIGNATURE_PATH, "utf8").trim(), "base64");
if (!verify(null, Buffer.from(checksum, "utf8"), publicKey, signature)) {
  throw new Error("Release signature verification failed");
}
'

ARCHIVE_PATH="$ARCHIVE_PATH" EXPECTED_ROOT="$BASENAME" PLATFORM="$PLATFORM" node --input-type=module <<'NODE'
import { spawnSync } from "node:child_process";

const archivePath = process.env.ARCHIVE_PATH;
const expectedRoot = process.env.EXPECTED_ROOT;
const platform = process.env.PLATFORM;

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function listTar() {
  const result = spawnSync("tar", ["-tvf", archivePath], { encoding: "utf8" });
  if (result.status !== 0) {
    fail(result.stderr.trim() || `failed to inspect ${archivePath}`);
  }

  return result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\S+)\s+.*?\s(?:\d{4}-\d{2}-\d{2}|\w{3}\s+\d{1,2})\s+\d{2}:\d{2}(?:\s+\d{4})?\s(.+)$/);
      return {
        type: line[0],
        path: match?.[2] ?? line.trim().split(/\s+/).at(-1),
      };
    });
}

function listZip() {
  const command = [
    "$ErrorActionPreference = 'Stop';",
    "Add-Type -AssemblyName System.IO.Compression.FileSystem;",
    `$archive = [System.IO.Compression.ZipFile]::OpenRead('${archivePath.replace(/'/g, "''")}');`,
    "try {",
    "  $archive.Entries | ForEach-Object {",
    "    $mode = ($_.ExternalAttributes -shr 16) -band 0xF000;",
    "    $type = if ($mode -eq 0xA000) { 'l' } elseif ($_.FullName.EndsWith('/')) { 'd' } else { '-' };",
    "    Write-Output ($type + ' ' + $_.FullName);",
    "  }",
    "} finally { $archive.Dispose() }",
  ].join(" ");
  const result = spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" });
  if (result.status !== 0) {
    fail(result.stderr.trim() || `failed to inspect ${archivePath}`);
  }

  return result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => ({ type: line[0], path: line.slice(2) }));
}

const entries = platform === "win32" ? listZip() : listTar();
if (entries.length === 0) {
  fail("archive is empty");
}

let hasCli = false;
let hasWrapper = false;
for (const entry of entries) {
  const normalized = entry.path.replace(/\\/g, "/").replace(/\/+$/g, "");
  const parts = normalized.split("/").filter(Boolean);

  if (entry.type === "l") {
    fail(`archive contains symbolic link: ${entry.path}`);
  }

  if (normalized.startsWith("/") || parts.length === 0 || parts[0] !== expectedRoot || parts.includes("..")) {
    fail(`archive contains unsafe path: ${entry.path}`);
  }

  if (normalized === `${expectedRoot}/dist/cli.js`) {
    hasCli = true;
  }
  if (normalized === `${expectedRoot}/bin/autohealer`) {
    hasWrapper = true;
  }
}

if (!hasCli) {
  fail("archive is missing dist/cli.js");
}
if (!hasWrapper) {
  fail("archive is missing bin/autohealer");
}
NODE

printf 'Verified %s\n' "$ARCHIVE_PATH"
