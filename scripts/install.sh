#!/usr/bin/env bash
# Install Autohealer from GitHub Releases or Cloudflare R2 (S3-compatible CDN).
# Usage:
#   curl -fsSL https://cli.getautohealer.com/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/goncalosoaresdev/autohealer-cli/main/scripts/install.sh | bash
#   AUTOHEALER_DOWNLOAD_BASE_URL=https://cli.getautohealer.com/releases curl -fsSL .../install.sh | bash
#   curl -fsSL ... | bash -s -- --version v0.1.0
set -euo pipefail

# Set when hosting install.sh on R2/CDN (overridable via AUTOHEALER_DOWNLOAD_BASE_URL).
DOWNLOAD_BASE_DEFAULT="${AUTOHEALER_DOWNLOAD_BASE_DEFAULT:-https://cli.getautohealer.com/releases}"

GITHUB_REPO="${AUTOHEALER_GITHUB_REPO:-goncalosoaresdev/autohealer-cli}"
DOWNLOAD_BASE_URL="${AUTOHEALER_DOWNLOAD_BASE_URL:-$DOWNLOAD_BASE_DEFAULT}"
INSTALL_ROOT="${AUTOHEALER_INSTALL_DIR:-$HOME/.autohealer/install}"
BIN_DIR="${AUTOHEALER_BIN_DIR:-$HOME/.autohealer/bin}"
REQUESTED_VERSION="${AUTOHEALER_VERSION:-}"
AUTOHEALER_INSTALL_TMP_DIR=""
RELEASE_PUBLIC_KEY_PEM="$(printf '%s\n%s\n%s\n' \
  '-----BEGIN PUBLIC KEY-----' \
  'MCowBQYDK2VwAyEA66w+Ec9lsFMkCOVVSUmb2sQlNYenRNjiOflXgBsw2wg=' \
  '-----END PUBLIC KEY-----')"

if [ "${AUTOHEALER_DEV_MODE:-}" = "1" ] && [ -n "${AUTOHEALER_RELEASE_PUBLIC_KEY_PEM:-}" ]; then
  RELEASE_PUBLIC_KEY_PEM="$AUTOHEALER_RELEASE_PUBLIC_KEY_PEM"
fi

while [ $# -gt 0 ]; do
  case "$1" in
    --version)
      REQUESTED_VERSION="${2:?--version requires a value}"
      shift 2
      ;;
    --repo)
      GITHUB_REPO="${2:?--repo requires owner/name}"
      shift 2
      ;;
    --base-url)
      DOWNLOAD_BASE_URL="${2:?--base-url requires a URL}"
      shift 2
      ;;
    -h | --help)
      echo "Usage: install.sh [--version vX.Y.Z] [--base-url URL] [--repo owner/name]"
      echo ""
      echo "Environment:"
      echo "  AUTOHEALER_DOWNLOAD_BASE_URL  R2/CDN root (default: https://cli.getautohealer.com/releases)"
      echo "  AUTOHEALER_VERSION            Pin release tag (e.g. v0.1.0)"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

info() {
  printf '==> %s\n' "$*"
}

warn() {
  printf 'warning: %s\n' "$*" >&2
}

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  if [ -n "${AUTOHEALER_INSTALL_TMP_DIR:-}" ]; then
    rm -rf "$AUTOHEALER_INSTALL_TMP_DIR"
  fi
}

trap cleanup EXIT

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Missing required command: $1"
}

require_safe_url() {
  case "$1" in
    https://* | http://localhost:* | http://127.0.0.1:* | http://localhost/* | http://127.0.0.1/*)
      ;;
    *)
      die "$2 must use HTTPS, except localhost development URLs."
      ;;
  esac
}

detect_platform() {
  local os arch

  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  arch="$(uname -m)"

  case "$os" in
    darwin) os="darwin" ;;
    linux) os="linux" ;;
    mingw* | msys* | cygwin*)
      os="win32"
      ;;
    *)
      die "Unsupported operating system: $os"
      ;;
  esac

  case "$arch" in
    arm64 | aarch64) arch="arm64" ;;
    x86_64 | amd64) arch="x64" ;;
    *)
      die "Unsupported CPU architecture: $arch"
      ;;
  esac

  if [ "$os" = "win32" ]; then
    die "Native Windows is not supported by this installer. Use WSL or install via npm when available."
  fi

  printf '%s-%s' "$os" "$arch"
}

resolve_version() {
  if [ -n "$REQUESTED_VERSION" ]; then
    printf '%s\n' "$REQUESTED_VERSION"
    return
  fi

  require_cmd curl

  if [ -n "$DOWNLOAD_BASE_URL" ]; then
    require_safe_url "$DOWNLOAD_BASE_URL" "AUTOHEALER_DOWNLOAD_BASE_URL"
    local base tag
    base="${DOWNLOAD_BASE_URL%/}"
    tag="$(curl -fsSL "${base}/latest.txt" | tr -d '[:space:]')"

    if [ -z "$tag" ]; then
      die "Could not read ${base}/latest.txt. Set AUTOHEALER_VERSION=vX.Y.Z"
    fi

    printf '%s\n' "$tag"
    return
  fi

  local tag
  tag="$(curl -fsSL "https://api.github.com/repos/${GITHUB_REPO}/releases/latest" | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)"

  if [ -z "$tag" ]; then
    die "Could not resolve latest release for ${GITHUB_REPO}. Set AUTOHEALER_VERSION=vX.Y.Z"
  fi

  printf '%s\n' "$tag"
}

normalize_version() {
  local version="$1"
  version="${version#v}"
  printf '%s\n' "$version"
}

download_release() {
  local version="$1"
  local platform_arch="$2"
  local platform="${platform_arch%-*}"
  local arch="${platform_arch#*-}"
  local version_plain
  version_plain="$(normalize_version "$version")"

  local basename="autohealer-${version_plain}-${platform}-${arch}"
  local archive_ext="tar.gz"
  if [ "$platform" = "win32" ]; then
    archive_ext="zip"
  fi

  local url
  if [ -n "$DOWNLOAD_BASE_URL" ]; then
    require_safe_url "$DOWNLOAD_BASE_URL" "AUTOHEALER_DOWNLOAD_BASE_URL"
    local base="${DOWNLOAD_BASE_URL%/}"
    url="${base}/${version}/${basename}.${archive_ext}"
  else
    url="https://github.com/${GITHUB_REPO}/releases/download/${version}/${basename}.${archive_ext}"
  fi
  AUTOHEALER_INSTALL_TMP_DIR="$(mktemp -d)"
  local tmp="$AUTOHEALER_INSTALL_TMP_DIR"

  info "Downloading ${url}"
  curl -fsSL "$url" -o "${tmp}/archive.${archive_ext}"

  curl -fsSL "${url}.sha256" -o "${tmp}/checksum" || die "Missing checksum for ${basename}.${archive_ext}"
  curl -fsSL "${url}.sha256.sig" -o "${tmp}/checksum.sig" || die "Missing checksum signature for ${basename}.${archive_ext}"

  RELEASE_PUBLIC_KEY_PEM="$RELEASE_PUBLIC_KEY_PEM" CHECKSUM_PATH="${tmp}/checksum" SIGNATURE_PATH="${tmp}/checksum.sig" node --input-type=module -e '
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const publicKey = createPublicKey(process.env.RELEASE_PUBLIC_KEY_PEM);
const checksum = readFileSync(process.env.CHECKSUM_PATH, "utf8");
const signature = Buffer.from(readFileSync(process.env.SIGNATURE_PATH, "utf8").trim(), "base64");
if (!verify(null, Buffer.from(checksum, "utf8"), publicKey, signature)) {
  throw new Error("Release signature verification failed");
}
' || die "Release signature verification failed"

  local expected actual
  expected="$(awk '{print $1}' < "${tmp}/checksum" | tr -d '[:space:]')"
  case "$expected" in
    [A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9][A-Fa-f0-9]) ;;
    *) die "Invalid checksum for ${basename}.${archive_ext}" ;;
  esac
  if command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "${tmp}/archive.${archive_ext}" | awk '{print $1}')"
  else
    actual="$(sha256sum "${tmp}/archive.${archive_ext}" | awk '{print $1}')"
  fi

  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    die "Checksum mismatch for ${basename}.${archive_ext}"
  fi
  info "Checksum verified"

  tar -tf "${tmp}/archive.${archive_ext}" | awk -v root="$basename" '
    {
      path=$0
      gsub(/\\/, "/", path)
      sub(/\/+$/, "", path)
      n=split(path, parts, "/")
      if (path ~ /^\// || n == 0 || parts[1] != root) {
        printf "unsafe archive path: %s\n", $0 > "/dev/stderr"
        exit 1
      }
      for (i = 1; i <= n; i++) {
        if (parts[i] == "..") {
          printf "unsafe archive path: %s\n", $0 > "/dev/stderr"
          exit 1
        }
      }
    }
  ' || die "Release archive contains unsafe paths"

  local target="${INSTALL_ROOT}/${version}-${platform_arch}"
  rm -rf "$target"
  rm -rf "${INSTALL_ROOT:?}/${basename}"
  mkdir -p "$INSTALL_ROOT" "$BIN_DIR"

  if [ "$archive_ext" = "tar.gz" ]; then
    tar -xzf "${tmp}/archive.${archive_ext}" -C "$INSTALL_ROOT"
    if [ -d "${INSTALL_ROOT}/${basename}" ]; then
      mv "${INSTALL_ROOT}/${basename}" "$target"
    fi
  else
    die "Unexpected archive type"
  fi

  if find "$target" -type l | grep -q .; then
    die "Release archive contains symbolic links"
  fi

  if [ ! -f "$target/dist/cli.js" ] || [ ! -f "$target/bin/autohealer" ]; then
    die "Release archive has an invalid bundle layout"
  fi

  rebuild_native_modules "$target"

  ln -sfn "$target" "${INSTALL_ROOT}/current"
  ln -sfn "${INSTALL_ROOT}/current/bin/autohealer" "${BIN_DIR}/autohealer"
  chmod +x "${BIN_DIR}/autohealer" 2>/dev/null || true
}

check_node() {
  if ! command -v node >/dev/null 2>&1; then
    die "Node.js 20+ is required. Install from https://nodejs.org/ then re-run this installer."
  fi

  local major
  major="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
  if [ "$major" -lt 20 ] 2>/dev/null; then
    die "Node.js 20+ is required (found $(node -v 2>/dev/null || echo unknown))."
  fi
}

rebuild_native_modules() {
  local target="$1"
  local script="$target/bin/rebuild-native-deps.sh"

  if [ -x "$script" ]; then
    "$script" "$target"
    return
  fi

  if [ ! -d "$target/node_modules/better-sqlite3" ]; then
    return
  fi

  if ! command -v npm >/dev/null 2>&1; then
    die "npm is required to compile native modules for $(node -v). Install Node from https://nodejs.org/"
  fi

  info "Compiling native modules for $(node -v)..."
  (cd "$target" && npm rebuild better-sqlite3 --silent) || die "Failed to rebuild native modules for $(node -v)"
  node -p "process.versions.modules" | tr -d '[:space:]' > "$target/.native-modules-abi"
}

path_hint() {
  case ":$PATH:" in
    *":${BIN_DIR}:"*) ;;
    *)
      warn "Add Autohealer to your PATH:"
      warn "  export PATH=\"${BIN_DIR}:\$PATH\""
      ;;
  esac
}

main() {
  require_cmd curl
  require_cmd tar
  check_node

  local version platform_arch
  version="$(resolve_version)"
  platform_arch="$(detect_platform)"

  info "Installing Autohealer ${version} for ${platform_arch}"
  download_release "$version" "$platform_arch"
  path_hint

  if command -v autohealer >/dev/null 2>&1; then
    info "Installed: $(autohealer --version 2>/dev/null || echo autohealer)"
  else
    info "Installed to ${BIN_DIR}/autohealer"
  fi

  info "Next: autohealer login"
}

main
