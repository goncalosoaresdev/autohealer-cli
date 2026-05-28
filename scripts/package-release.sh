#!/usr/bin/env bash
# Build a platform release archive: dist + production node_modules + bin wrapper.
# Usage: ./scripts/package-release.sh <version> <platform> <arch>
# Example: ./scripts/package-release.sh 0.1.0 darwin arm64
set -euo pipefail

VERSION="${1:?Usage: package-release.sh <version> <platform> <arch>}"
PLATFORM="${2:?}"
ARCH="${3:?}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ARTIFACT_BASENAME="autohealer-${VERSION}-${PLATFORM}-${ARCH}"
STAGING_ROOT="${RELEASE_STAGING_DIR:-$ROOT/.release-staging}"
OUTPUT_DIR="${RELEASE_OUTPUT_DIR:-$ROOT/release-artifacts}"
STAGING="$STAGING_ROOT/${ARTIFACT_BASENAME}"

cd "$ROOT"

PKG_BACKUP="$(mktemp)"
LOCK_BACKUP="$(mktemp)"

restore_version_files() {
  if [ -f "$PKG_BACKUP" ]; then
    cp "$PKG_BACKUP" package.json
    cp "$LOCK_BACKUP" package-lock.json
    rm -f "$PKG_BACKUP" "$LOCK_BACKUP"
  fi
}

trap restore_version_files EXIT

cp package.json "$PKG_BACKUP"
cp package-lock.json "$LOCK_BACKUP"

npm version "$VERSION" --no-git-tag-version --allow-same-version --silent

rm -rf "$STAGING"
mkdir -p "$STAGING/bin" "$STAGING/dist" "$STAGING_ROOT" "$OUTPUT_DIR"

echo "Building Autohealer ${VERSION} for ${PLATFORM}-${ARCH}..."

npm ci
npm run build
npm prune --production

cp -R dist node_modules package.json "$STAGING/"
cp "$ROOT/autohealer.example.yml" "$STAGING/" 2>/dev/null || true
cp "$ROOT/scripts/autohealer-wrapper.sh" "$STAGING/bin/autohealer"
cp "$ROOT/scripts/rebuild-native-deps.sh" "$STAGING/bin/rebuild-native-deps.sh"
chmod +x "$STAGING/bin/autohealer" "$STAGING/bin/rebuild-native-deps.sh"

# Runtime execution does not need npm's generated command shims, and they are
# commonly symlinks. Keep release archives symlink-free so extraction checks stay strict.
rm -rf "$STAGING/node_modules/.bin"

first_symlink="$(find "$STAGING" -type l -print | sed -n '1p')"
if [ -n "$first_symlink" ]; then
  echo "error: release staging contains symbolic link: $first_symlink" >&2
  exit 1
fi

create_zip_archive() {
  local source_dir="$1"
  local archive_path="$2"
  local base_name
  base_name="$(basename "$source_dir")"
  local parent_dir
  parent_dir="$(dirname "$source_dir")"
  local powershell_source_dir
  local powershell_archive_path

  powershell_path() {
    if command -v cygpath >/dev/null 2>&1; then
      cygpath -w "$1"
      return
    fi

    printf '%s' "$1"
  }

  powershell_quote() {
    printf "'%s'" "$(printf '%s' "$1" | sed "s/'/''/g")"
  }

  powershell_source_dir="$(powershell_path "$source_dir")"
  powershell_archive_path="$(powershell_path "$archive_path")"

  if command -v zip >/dev/null 2>&1; then
    (cd "$parent_dir" && zip -rq "$archive_path" "$base_name")
    return
  fi

  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command \
      "Compress-Archive -LiteralPath $(powershell_quote "$powershell_source_dir") -DestinationPath $(powershell_quote "$powershell_archive_path") -Force"
    return
  fi

  if command -v powershell >/dev/null 2>&1; then
    powershell -NoProfile -Command \
      "Compress-Archive -LiteralPath $(powershell_quote "$powershell_source_dir") -DestinationPath $(powershell_quote "$powershell_archive_path") -Force"
    return
  fi

  if command -v pwsh >/dev/null 2>&1; then
    pwsh -NoProfile -Command \
      "Compress-Archive -LiteralPath $(powershell_quote "$powershell_source_dir") -DestinationPath $(powershell_quote "$powershell_archive_path") -Force"
    return
  fi

  if tar --version 2>/dev/null | grep -qi 'bsdtar'; then
    tar -a -cf "$archive_path" -C "$parent_dir" "$base_name"
    return
  fi

  echo "error: cannot create zip archive (need zip, PowerShell, pwsh, or bsdtar)" >&2
  exit 1
}

if [ "$PLATFORM" = "win32" ]; then
  ARCHIVE_PATH="$OUTPUT_DIR/${ARTIFACT_BASENAME}.zip"
  rm -f "$ARCHIVE_PATH" "${ARCHIVE_PATH}.sha256"
  create_zip_archive "$STAGING" "$ARCHIVE_PATH"
else
  ARCHIVE_PATH="$OUTPUT_DIR/${ARTIFACT_BASENAME}.tar.gz"
  rm -f "$ARCHIVE_PATH" "${ARCHIVE_PATH}.sha256"
  tar -czf "$ARCHIVE_PATH" -C "$STAGING_ROOT" "$ARTIFACT_BASENAME"
fi

if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$ARCHIVE_PATH" | awk '{print $1}' > "${ARCHIVE_PATH}.sha256"
elif command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$ARCHIVE_PATH" | awk '{print $1}' > "${ARCHIVE_PATH}.sha256"
fi

if [ ! -f "${ARCHIVE_PATH}.sha256" ]; then
  echo "error: cannot create checksum (need shasum or sha256sum)" >&2
  exit 1
fi

if [ -z "${AUTOHEALER_RELEASE_PRIVATE_KEY_PEM:-}" ]; then
  echo "error: AUTOHEALER_RELEASE_PRIVATE_KEY_PEM is required to sign release checksums" >&2
  exit 1
fi

CHECKSUM_PATH="${ARCHIVE_PATH}.sha256" CHECKSUM_SIG_PATH="${ARCHIVE_PATH}.sha256.sig" node --input-type=module -e '
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const privateKeyPem = process.env.AUTOHEALER_RELEASE_PRIVATE_KEY_PEM;
if (!privateKeyPem) {
  throw new Error("AUTOHEALER_RELEASE_PRIVATE_KEY_PEM is required");
}

const checksum = readFileSync(process.env.CHECKSUM_PATH, "utf8");
const signature = sign(null, Buffer.from(checksum, "utf8"), createPrivateKey(privateKeyPem));
writeFileSync(process.env.CHECKSUM_SIG_PATH, `${signature.toString("base64")}\n`, "utf8");
'

echo "Created $ARCHIVE_PATH"
if [ -f "${ARCHIVE_PATH}.sha256" ]; then
  echo "Checksum: $(cat "${ARCHIVE_PATH}.sha256")"
fi
echo "Signature: ${ARCHIVE_PATH}.sha256.sig"

# Restore dev dependencies for local development after packaging.
npm ci >/dev/null
