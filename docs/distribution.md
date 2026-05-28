# Distributing Autohealer

Autohealer is open source. Users can build from source, and maintainers also publish **versioned, signed archives** on GitHub Releases and the official CDN.

Local `run` and `watch` work with `autohealer login --local`. Cloud login is optional and reserved for project-operated cloud features.

## User install

From source:

```bash
npm install
npm run build
npm link
autohealer login --local
```

Official signed release:

```bash
curl -fsSL https://raw.githubusercontent.com/goncalosoaresdev/autohealer-cli/main/scripts/install.sh | bash
```

Pin a version:

```bash
curl -fsSL https://raw.githubusercontent.com/goncalosoaresdev/autohealer-cli/main/scripts/install.sh | bash -s -- --version v0.1.0
```

Install location:

| Path | Purpose |
|------|---------|
| `~/.autohealer/install/<version>-<platform>-<arch>/` | Versioned bundle |
| `~/.autohealer/install/current` | Symlink to active version |
| `~/.autohealer/bin/autohealer` | Wrapper on your PATH |

**Requires Node.js 20+** and **npm** on PATH (the bundle ships compiled JS + native `better-sqlite3`, not a standalone Node runtime). After install, update, and on each CLI start, Autohealer rebuilds `better-sqlite3` for your Node version when needed (for example after upgrading Node with Homebrew or apt).

Supported install targets: **macOS** (arm64, x64), **Linux** (arm64, x64), and **WSL** (reported as linux). Each release archive is built on that OS/arch in CI; the rebuild step recompiles for your local Node, not a different OS. Linux hosts also need C++ build tools for that one-time compile (`build-essential` / `build-base` plus `python3` on minimal images).

After install:

```bash
export PATH="$HOME/.autohealer/bin:$PATH"   # if the installer warned about PATH
autohealer config env init   # creates ~/.autohealer/.env
autohealer login --local
autohealer doctor
autohealer update   # install the latest release in place
```

Check for updates without installing:

```bash
autohealer update --check
```

## Maintainer: cut a release

1. Bump `version` in `package.json`.
2. Commit and tag:

```bash
git tag v0.1.0
git push origin v0.1.0
```

3. GitHub Actions workflow `.github/workflows/release.yml` builds:

| Asset | Runner |
|-------|--------|
| `autohealer-X.Y.Z-darwin-arm64.tar.gz` | macos-15 |
| `autohealer-X.Y.Z-darwin-x64.tar.gz` | macos-15-intel |
| `autohealer-X.Y.Z-linux-x64.tar.gz` | ubuntu-24.04 |
| `autohealer-X.Y.Z-linux-arm64.tar.gz` | ubuntu-24.04-arm |
| `autohealer-X.Y.Z-win32-x64.zip` | windows-latest |

Each archive includes `dist/`, production `node_modules/`, `bin/autohealer` wrapper, and `autohealer.example.yml`.

4. Attach checksums (`.sha256`) and Ed25519 checksum signatures (`.sha256.sig`) for every archive. `scripts/package-release.sh` creates both and requires `AUTOHEALER_RELEASE_PRIVATE_KEY_PEM`. The installer and updater reject unsigned releases.

Generate a release signing key once, store the private key in CI secrets, and pin the public key in both `src/update/config.ts` and `scripts/install.sh`:

```bash
node --input-type=module -e 'import { generateKeyPairSync } from "node:crypto"; const { publicKey, privateKey } = generateKeyPairSync("ed25519"); console.log(privateKey.export({ type: "pkcs8", format: "pem" })); console.error(publicKey.export({ type: "spki", format: "pem" }));'
```

### Local dry-run

```bash
export AUTOHEALER_RELEASE_PRIVATE_KEY_PEM="$(cat /path/to/autohealer-release-private-key.pem)"
npm run release:package -- 0.1.0 darwin arm64
ls -la release-artifacts/
```

## Official CDN

Maintainers serve official binaries and `install.sh` from **`cli.getautohealer.com`**.

```bash
curl -fsSL https://cli.getautohealer.com/install.sh | bash
```

The release workflow uploads to Cloudflare R2 when maintainer secrets are configured. If those secrets are missing, the R2 upload step is skipped and GitHub Releases remain the fallback.

Required maintainer secrets:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`
- `AUTOHEALER_RELEASE_PRIVATE_KEY_PEM`

Optional maintainer variable:

- `R2_PUBLIC_BASE_URL`

## Security notes

- Release assets are public.
- Release archives are verified with Ed25519 signatures over the checksum file. Keep the private key only in CI secrets. The public-key override (`AUTOHEALER_RELEASE_PUBLIC_KEY_PEM`) is ignored unless `AUTOHEALER_DEV_MODE=1`.
- The tracked release public key is not secret. It lets installers verify artifacts signed by the private key.
- Open-source local use is through `autohealer login --local`; cloud features use `autohealer login`.
- Rotate Stripe/web tokens independently of CLI releases.

## Windows

The bash installer targets macOS, Linux, and WSL. Native Windows users should install via npm when published.
