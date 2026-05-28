#!/usr/bin/env bash
# Upload release artifacts and install.sh to Cloudflare R2 (S3-compatible API).
#
# Required environment variables:
#   R2_ACCOUNT_ID
#   R2_ACCESS_KEY_ID
#   R2_SECRET_ACCESS_KEY
#   R2_BUCKET
#   RELEASE_VERSION     — tag, e.g. v0.1.0
#
# Optional:
#   R2_PUBLIC_BASE_URL  — printed after upload (your custom domain or r2.dev URL)
#   ARTIFACTS_DIR       — default: release-artifacts
#
# Usage:
#   RELEASE_VERSION=v0.1.0 ./scripts/upload-r2.sh
set -euo pipefail

RELEASE_VERSION="${RELEASE_VERSION:?Set RELEASE_VERSION (e.g. v0.1.0)}"
ARTIFACTS_DIR="${ARTIFACTS_DIR:-release-artifacts}"
R2_ACCOUNT_ID="${R2_ACCOUNT_ID:?Missing R2_ACCOUNT_ID}"
R2_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID:?Missing R2_ACCESS_KEY_ID}"
R2_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY:?Missing R2_SECRET_ACCESS_KEY}"
R2_BUCKET="${R2_BUCKET:?Missing R2_BUCKET}"
R2_PUBLIC_BASE_URL="${R2_PUBLIC_BASE_URL:-https://cli.getautohealer.com}"

ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
export AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}"
export AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}"
export AWS_DEFAULT_REGION="auto"

r2_s3() {
  command aws "$@" --endpoint-url "${ENDPOINT}"
}

content_type() {
  case "$1" in
    *.tar.gz) printf '%s' "application/gzip" ;;
    *.zip) printf '%s' "application/zip" ;;
    *.sha256 | *.sha256.sig) printf '%s' "text/plain" ;;
    *) printf '%s' "application/octet-stream" ;;
  esac
}

if ! command -v aws >/dev/null 2>&1; then
  echo "error: AWS CLI is required (aws s3 cp ...)" >&2
  exit 1
fi

if [ ! -d "$ARTIFACTS_DIR" ]; then
  echo "error: artifacts directory not found: $ARTIFACTS_DIR" >&2
  exit 1
fi

PREFIX="releases/${RELEASE_VERSION}"
shopt -s nullglob
files=("$ARTIFACTS_DIR"/autohealer-*)

if [ ${#files[@]} -eq 0 ]; then
  echo "error: no autohealer-* files in ${ARTIFACTS_DIR}" >&2
  exit 1
fi

echo "Uploading ${#files[@]} file(s) to s3://${R2_BUCKET}/${PREFIX}/"

for file in "${files[@]}"; do
  name="$(basename "$file")"
  echo "  -> ${PREFIX}/${name}"
  r2_s3 s3 cp "$file" "s3://${R2_BUCKET}/${PREFIX}/${name}" \
    --content-type "$(content_type "$name")"
done

printf '%s\n' "${RELEASE_VERSION}" | r2_s3 s3 cp - "s3://${R2_BUCKET}/releases/latest.txt" \
  --content-type "text/plain"

if [ -f "scripts/install.sh" ]; then
  install_file="$(mktemp)"
  cp "scripts/install.sh" "$install_file"

  if [ -n "${R2_PUBLIC_BASE_URL:-}" ]; then
    releases_base="${R2_PUBLIC_BASE_URL%/}/releases"
    if [[ "$OSTYPE" == "darwin"* ]]; then
      sed -i '' "s|^DOWNLOAD_BASE_DEFAULT=.*|DOWNLOAD_BASE_DEFAULT=\"${releases_base}\"|" "$install_file"
    else
      sed -i "s|^DOWNLOAD_BASE_DEFAULT=.*|DOWNLOAD_BASE_DEFAULT=\"${releases_base}\"|" "$install_file"
    fi
  fi

  echo "  -> install.sh"
  r2_s3 s3 cp "$install_file" "s3://${R2_BUCKET}/install.sh" \
    --content-type "text/plain"
  rm -f "$install_file"
fi

if [ -n "${R2_PUBLIC_BASE_URL:-}" ]; then
  base="${R2_PUBLIC_BASE_URL%/}"
  echo ""
  echo "Public install:"
  echo "  curl -fsSL ${base}/install.sh | bash"
  echo "Latest version:"
  echo "  ${base}/releases/latest.txt"
fi
