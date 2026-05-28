# Distribution and self-update (implemented)

Operational docs: [../distribution.md](../distribution.md), [../review.md](../review.md), [../patch.md](../patch.md)

Autohealer can be built from source. The update system applies only to official install-script bundles.

## Build and package

```bash
npm run build          # tsup → dist/cli.js + .d.ts
npm run release:package # bash scripts/package-release.sh
```

Published npm package includes `dist/` only (`package.json` `"files"`).

Binary name: `autohealer` → `dist/cli.js` with shebang.

## Install paths

Install script places bundle under `~/.autohealer/install/` and wrapper in `~/.autohealer/bin/autohealer`.

Detection: `src/update/install-root.ts` — `readInstalledVersion()`, `resolveInstalledBundleRoot()`.

## Update system

Module: `src/update/`

| File | Role |
|------|------|
| `update.ts` | Download, verify, extract, swap bundle |
| `config.ts` | Official R2 URL, GitHub repo, public signing key |
| `platform.ts` | OS/arch archive naming |
| `version.ts` | Semver compare |
| `hint.ts` | One-line update nudge (24h cache) |

Flow:

1. Resolve target version (`latest.txt` or GitHub API or `--version`).
2. Download platform tarball + `.sha256` + `.sha256.sig`.
3. Verify checksum and Ed25519 signature (`AUTOHEALER_RELEASE_PUBLIC_KEY_PEM` embedded).
4. Extract to staging, atomic rename into install dir.
5. EXDEV fallback: copy tree when `/tmp` and install dir differ (Linux).

## Release process

See [../review.md](../review.md) (pre-release review), then [../patch.md](../patch.md):

1. `npm version patch --no-git-tag-version`
2. Write `docs/releases/X.Y.Z.md`
3. `npm run typecheck && npm test && npm run build`
4. Commit `chore: release vX.Y.Z`, tag `vX.Y.Z`, push
5. GitHub Actions builds signed official archives → R2 optional upload

## Security

- Release signing key rotated per `641c31f`, `637843a` commits.
- Smoke tests: `c859db2` — release artifact verification in CI.

## Environment variables (update)

| Variable | Purpose |
|----------|---------|
| `AUTOHEALER_DOWNLOAD_BASE_URL` | Custom R2/CDN base |
| `AUTOHEALER_SKIP_UPDATE_CHECK` | Disable startup hint |
| `AUTOHEALER_RELEASE_PRIVATE_KEY_PEM` | Local release packaging only |

The release public key is safe to publish and is embedded so installers/updaters can verify official artifacts. The matching private key must stay in maintainer-controlled secrets.

## Version source

`readCliVersion()` in `src/version.ts` reads `package.json` at build/runtime.
