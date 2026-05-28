#!/usr/bin/env bash
# Ensure package.json matches the git tag before cutting a release.
# Usage: ./scripts/verify-release-version.sh <version-without-v>
set -euo pipefail

TAG_VERSION="${1:?Usage: verify-release-version.sh <version-without-v>}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PKG_VERSION="$(node -p "require('./package.json').version")"

if [ "$PKG_VERSION" != "$TAG_VERSION" ]; then
  echo "error: package.json version (${PKG_VERSION}) must match release tag (v${TAG_VERSION})" >&2
  echo "  Run: npm version ${TAG_VERSION} --no-git-tag-version" >&2
  exit 1
fi

echo "Release version OK: v${TAG_VERSION}"
