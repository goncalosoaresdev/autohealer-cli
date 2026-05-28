# Task: Open-source readiness

**Status:** In progress  
**Depends on:** [../specs/overview.md](../specs/overview.md), [../specs/auth-and-entitlements.md](../specs/auth-and-entitlements.md), [../specs/distribution-update.md](../specs/distribution-update.md), [../distribution.md](../distribution.md)

Prepare this CLI repository to become public open source without leaking private operational details, confusing contributors, or breaking the current signed release/update model.

Constraint: keep launch changes mostly documentation, metadata, and repository hygiene. Avoid infrastructure or code changes unless they remove a clear public-launch risk.

## Goal

Make the repo safe and useful for public readers:

- clear license and ownership
- no secrets or private-only artifacts
- public-friendly install and development docs
- contribution and security process
- clean release story
- explicit local vs cloud/commercial behavior
- CI that works for forks and pull requests

## Minimal launch scope

Do these before changing repository visibility:

1. Add root `LICENSE`.
2. Add minimal `SECURITY.md` and `CONTRIBUTING.md`.
3. Rewrite README to be local-first (`autohealer login --local`) and public-friendly.
4. Remove or explicitly justify tracked test release artifacts.
5. Update private-era distribution/auth docs so they do not contradict open source.
6. Run current-tree and git-history secret audit.
7. Keep existing CI/release workflows unless the audit finds a concrete public-launch issue.

Defer infrastructure enhancements such as CodeQL, dependency review, npm publishing, release-key flexibility for forks, and new release channels.

## Initial repo findings

| Area | Finding | Risk |
|------|---------|------|
| License | `package.json` says `MIT`, but there is no root `LICENSE` file | Public users cannot reliably understand rights |
| Community files | No `CONTRIBUTING.md`, `SECURITY.md`, or `CODE_OF_CONDUCT.md` | Contributors lack process and security reporting path |
| Distribution docs | Private-era distribution wording must be removed | Contradicts open-source intent if left in place |
| Release flow | `.github/workflows/release.yml` requires private signing and R2 secrets | Public repo needs clear maintainer-only release docs; workflow can stay as-is for launch |
| CDN defaults | `scripts/install.sh` and `src/update/config.ts` default to `cli.getautohealer.com` and `goncalosoaresdev/autohealer-cli` | Fine for official builds, but must be documented as official-channel defaults |
| Cloud auth | README promotes cloud login, while local mode exists | Open-source users need local-first quick start |
| Entitlements | `run` and `watch` accept local sessions, but old docs still emphasize entitlement gating in places | Public positioning must be consistent |
| Public key | `autohealer-release-public-key.pem` and embedded public key are tracked | Public key is safe, but must be documented as verification material |
| Release artifacts | `release-artifacts/autohealer-0.1.0-test-*` are tracked | Test binaries should not ship in public source unless intentionally documented |
| `.env` | Local `.env` exists in workspace but is gitignored | Verify it was never committed; rotate secrets if history says otherwise |
| Docs archive | Legacy/private docs are kept under `docs/archive/` | Public readers may find outdated private assumptions unless labeled clearly |
| Package metadata | `author`, `repository`, `bugs`, and `homepage` are missing | npm/GitHub presentation will be weak |
| GitHub repo settings | Visibility, description, topics, branch protection, and issue/discussion settings are outside the codebase | Must be handled manually at launch |
| `.env.example` | Shows `AUTOHEALER_SKIP_AUTH` but may not show the required `AUTOHEALER_DEV_MODE=1` pair | Public users may copy an invalid auth-bypass setup |

## Product stance to decide

Choose this before rewriting docs:

| Question | Recommended answer |
|----------|--------------------|
| Is the CLI fully open source? | Yes, source is public under MIT |
| Are official binaries signed by the project? | Yes, official releases remain signed |
| Can users self-host/local-run without Autohealer cloud? | Yes, `autohealer login --local` |
| Are there paid cloud features later? | Yes, but they must be optional and clearly separated |
| Does open-source mean public support for all deployments? | No; define community vs commercial support |
| Where will the public repo live? | `goncalosoaresdev/autohealer-cli` |
| License | MIT |
| Security contact | GitHub Security Advisories |
| Code of Conduct | Deferred |
| GitHub Issues scope | Bugs and feature requests only |
| Fork release keys | Keep current official-key model for launch |

Recommended positioning:

> Autohealer CLI is open source and can run locally with `autohealer login --local`. Official cloud login and signed release channels are optional project-operated services.

## Phase 1 — Legal and repository identity

Add:

- `LICENSE` matching `package.json` (`MIT`) or change `package.json` if another license is chosen.
- `CONTRIBUTING.md`.
- `SECURITY.md`.

Optional:

- `CODE_OF_CONDUCT.md`, if you want a standard community baseline.
- `SUPPORT.md`, if GitHub Issues should not be the default place for usage support.
- `NOTICE`, only if required by included assets or future dependencies.

Update `package.json`:

```json
{
  "author": "<owner>",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/goncalosoaresdev/autohealer-cli.git"
  },
  "bugs": {
    "url": "https://github.com/goncalosoaresdev/autohealer-cli/issues"
  },
  "homepage": "https://github.com/goncalosoaresdev/autohealer-cli#readme"
}
```

After package metadata changes:

- Update `package-lock.json` if npm changes the root package metadata there.
- Keep `license` consistent across `package.json`, `package-lock.json`, and root `LICENSE`.

Repository decision:

- Public repo will live under the personal account: `goncalosoaresdev/autohealer-cli`.

Minimal recommendation:

- Keep package name and binary name as `autohealer`.
- Keep license as MIT.
- Defer `CODE_OF_CONDUCT.md` for launch.
- Use GitHub Security Advisories as the security contact.

## Phase 2 — Secret and history audit

Run before making the repository public:

```bash
git ls-files | rg '(^\.env|\.pem$|\.key$|release-artifacts|autohealer\.yml$)'
git log --all --stat -- .env autohealer.yml '*.pem' '*.key'
git log --all -G '(api[_-]?key|secret|token|password|private[_-]?key|BEGIN (RSA |OPENSSH |EC )?PRIVATE|webhook_url\s*:\s*https?://)'
```

Initial working-tree observations:

- `.env` exists locally but is ignored by `.gitignore`.
- `.env.example` is tracked and contains empty placeholders only.
- `autohealer-release-public-key.pem` is tracked. This is a public verification key, not a secret.
- Release test artifacts were tracked under `release-artifacts/`; they are removed in the open-source readiness changes.

Required actions:

1. Confirm `.env` and `autohealer.yml` have never been committed.
2. Confirm no private signing key, R2 secret, provider token, webhook URL, or real user credential appears in history.
3. If any secret appears in history, rotate it. History rewriting is optional only after rotation; do not rely on rewriting alone.
4. Remove tracked `release-artifacts/` test archives before public launch.
5. Keep tracked test artifacts out of source. Do not gitignore `release-artifacts/` until `.github/workflows/release.yml` artifact upload behavior is verified.

Recommendation:

- Remove tracked test release artifacts from source. Keep generated release files out of commits; only gitignore `release-artifacts/` after verifying it does not break `.github/workflows/release.yml` artifact upload.
- Keep the release public key in the repo. This is normal for signed releases: users and installers need the public key to verify artifacts.
- Consider renaming it to `release-signing-public-key.pem` or documenting the existing filename so contributors do not confuse it with private signing material.
- Treat public key changes as security-sensitive PRs requiring maintainer review and release-note mention.

## Phase 3 — Public README rewrite

README should become local-first:

1. Project summary.
2. Open-source/local quick start:

```bash
npm install
npm run build
npm link
autohealer login --local
autohealer init
autohealer config validate
autohealer doctor
```

3. Official install-script path as a signed-release convenience.
4. Cloud login as optional.
5. Required third-party credentials by provider.
6. Agent CLI prerequisites.
7. Security model and local data paths.
8. Contributing link.

Rewrite or remove phrasing that implies:

- source is private
- cloud subscription is required for local `run` / `watch`
- Discord is required when Telegram is also supported
- R2/CDN is the only install path

README cleanup covered:

- Source install is first.
- Quick start uses `autohealer login --local`.
- Prerequisites allow Discord or Telegram notifications.
- Agent list includes Copilot.
- `.env.example` documents `AUTOHEALER_DEV_MODE=1` next to `AUTOHEALER_SKIP_AUTH=1`.

## Phase 4 — Docs cleanup

Update these docs before public launch:

| File | Required change |
|------|-----------------|
| `docs/distribution.md` | Remove "closed source"; explain official signed releases vs source builds |
| `docs/distribution.md` | Keep only short maintainer notes for official CDN publishing |
| `docs/specs/distribution-update.md` | Clarify update checks target official signed releases |
| `docs/specs/overview.md` | Update gated-command wording to local/cloud session model |
| `docs/specs/auth-and-entitlements.md` | Ensure local mode is the public self-host path |
| `docs/cli-auth-api.md` | Mark cloud API contract as optional/commercial integration |
| `docs/archive/*` | Add clearer historical disclaimers where private-era assumptions remain |
| `.env.example` and `src/init/templates.ts` | Ensure auth-bypass comments mention both required env vars together |

Add:

- A short README section explaining open-source CLI vs optional official cloud service.

Optional later:

- `docs/open-source.md` if README becomes too long.
- `docs/maintainers/release.md` if release steps should be separated from user docs.

## Phase 5 — Release and install model

Current release model:

- signed archives from GitHub Actions
- optional R2 upload to `cli.getautohealer.com`
- update checks against official release endpoints
- installer embeds a release public key

Open-source-safe model:

- Official releases continue to use the project signing key.
- Forks can build from source without official signing.
- Fork maintainers can override:
  - `AUTOHEALER_GITHUB_REPO`
  - `AUTOHEALER_DOWNLOAD_BASE_URL`
  - `AUTOHEALER_RELEASE_PUBLIC_KEY_PEM` only in dev mode today

Later decisions, not required for initial public launch:

1. Should forks be able to configure a different release public key without `AUTOHEALER_DEV_MODE=1`?
2. Should npm publishing be supported as the primary open-source install path?
3. Should official release assets stay under the same repo, or move to a separate releases repo/CDN?

Recommended v1:

- Keep signed official releases.
- Document source install as the default open-source path.
- Keep R2 as maintainer-only.
- Keep the current official public-key model for launch.
- Add npm publishing later only after native `better-sqlite3` packaging expectations are clear.

## Phase 6 — CI for public contributions

Current CI is suitable for public PRs:

- checkout
- Node 22
- `npm ci`
- `npm run typecheck`
- `npm test`
- `npm run build`

Review for public-readiness:

- CI does not require secrets.
- Release workflow only runs on tags.
- Release workflow requires protected `production` environment and secrets.
- Pull requests from forks should not trigger secret-dependent jobs.

Optional later additions:

- Dependency review or `npm audit` policy, if wanted.
- CodeQL for TypeScript.
- Branch protection requiring CI.
- Issue and PR templates.

Minimal launch recommendation:

- Keep `.github/workflows/ci.yml` unchanged.
- Keep `.github/workflows/release.yml` unchanged, but document that release secrets are maintainer-only.
- Configure branch protection in GitHub settings after the repo is public.
- Enable GitHub private vulnerability reporting / Security Advisories for the repository.
- Enable GitHub secret scanning and push protection if available for the account/repo.

## Phase 7 — Security and abuse model

Because Autohealer runs local agent CLIs and validation commands, public docs must be explicit:

- Do not run Autohealer on untrusted repositories without reviewing config.
- `validation.commands` executes configured shell commands.
- Agent CLIs may edit worktrees and consume third-party credits.
- Tokens are read from env/config and redacted from logs best effort.
- Workspaces and logs live under `~/.autohealer/`.
- Release installer verifies checksums/signatures for official builds.

Add to `SECURITY.md`:

- supported versions
- vulnerability reporting contact
- secret leakage policy
- disclosure expectations
- note that prompt injection through issue content is in scope as a security-sensitive area
- note that security reports should use GitHub Security Advisories, not public issues

## Phase 8 — Community workflow

Minimal launch:

- `CONTRIBUTING.md`
- `SECURITY.md`

Optional, but useful soon after launch:

- `.github/ISSUE_TEMPLATE/bug_report.yml`
- `.github/ISSUE_TEMPLATE/feature_request.yml`
- `.github/PULL_REQUEST_TEMPLATE.md`
- `CODE_OF_CONDUCT.md`
- `SUPPORT.md`

`CONTRIBUTING.md` should include:

- setup
- test commands
- coding style
- docs/playbook update rule
- how to add providers/agents
- how to run without cloud login (`autohealer login --local`)
- release process is maintainer-only
- GitHub Issues are for bugs and feature requests, not general support.

## Phase 9 — Publication checklist

Before flipping visibility to public:

- [x] Root `LICENSE` exists and matches `package.json`.
- [x] `SECURITY.md` points to GitHub Security Advisories.
- [x] `README.md` is local-first and public-friendly.
- [ ] Private-era docs rewritten or clearly archived.
- [ ] No tracked private release artifacts.
- [x] No secrets in current tree.
- [ ] Git history audited for secrets; any exposed secret rotated.
- [ ] `.env`, `autohealer.yml`, local state, and release staging ignored.
- [x] `.env.example` does not document invalid auth-bypass env usage.
- [ ] CI passes on a clean clone.
- [ ] Release workflow still uploads generated artifacts; decide separately whether `release-artifacts/` can be gitignored safely.
- [ ] Release workflow protected by environment/secrets.
- [x] Security/contact process documented.
- [x] Contribution process documented.
- [ ] GitHub repo description, topics, and homepage set.
- [ ] GitHub Security Advisories / private vulnerability reporting enabled.
- [ ] Secret scanning and push protection enabled if available.
- [ ] Branch protection enabled or explicitly deferred until after public launch.
- [ ] First public release notes prepared.

After publication:

- [ ] Create a public announcement issue/discussion if desired.
- [ ] Watch first external PRs for missing docs.
- [ ] Verify install script still works from the public repo.
- [ ] Verify `autohealer login --local` path is clear for users without cloud access.

## Recommended implementation order

1. Add root `LICENSE`, `CONTRIBUTING.md`, and `SECURITY.md`.
2. Remove or justify tracked release test artifacts.
3. Rewrite README for local-first open source.
4. Update distribution/auth docs.
5. Run secret/history audit.
6. Make a fresh tagged release after docs cleanup if you want a clean public release point.
7. Flip repo visibility.
8. Configure GitHub repo metadata/settings.

## Implementation progress

Completed in the working tree:

- Added MIT `LICENSE`.
- Added `SECURITY.md` using GitHub Security Advisories.
- Added `CONTRIBUTING.md` with setup, local mode, verification, docs, provider/agent extension, and PR rules.
- Reworked README install and quick start docs around source install and `autohealer login --local`.
- Clarified official signed releases, R2 publishing, update checks, and cloud login as optional/maintainer-operated paths.
- Updated package metadata for `goncalosoaresdev/autohealer-cli`.
- Removed tracked test release archives from `release-artifacts/`.
- Updated `.env.example` and init templates for public-facing auth/agent guidance.
- Ran local markdown link check, focused current-tree secret scan, typecheck, tests, and build.

Still pending before publication:

- Commit the tracked release artifact deletions.
- Complete a git-history secret audit and rotate anything exposed before public visibility.
- Decide whether `docs/archive/` needs broad disclaimers or whether historical context is acceptable.
- Verify release artifact upload behavior before adding `release-artifacts/` to `.gitignore`.
- Configure GitHub repository settings: description, topics, Security Advisories/private vulnerability reporting, secret scanning, push protection, and branch protection.

## Non-goals

- Removing official cloud login.
- Removing signed official releases.
- Supporting arbitrary fork update keys in v1.
- Adding new infrastructure requirements before launch.
- Publishing to npm before the native dependency story is explicit.
- Rewriting all historical archive docs; clear disclaimers are enough.

## Maintainer decisions

1. License: MIT.
2. Security contact: GitHub Security Advisories.
3. Code of Conduct: defer for launch.
4. Tracked release test artifacts: remove.
5. Support boundary: GitHub Issues are for bugs and feature requests only.
6. Fork release keys: keep current official public-key model for launch.

## Deferred open questions

1. Should official releases remain branded as `autohealer`, or should forks use a different package/binary name?
2. Should cloud entitlement checks stay in the open-source CLI as optional cloud mode?
3. Do you want npm publishing after the first public release?
4. Should forks be able to configure non-official update signing keys without dev mode?
