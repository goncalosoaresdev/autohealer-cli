# Pre-release review

Complete this checklist **before** [patch.md](./patch.md). It covers reviewing git changes, polishing the diff, hunting for breaking behavior, and checking for vulnerabilities. Do not bump the version or cut a release until every blocking item is resolved or explicitly accepted.

## When to use

- Before any patch/minor release (`patch.md` step 2 onward).
- After a feature branch merges to `main`, before tagging.
- When an agent or maintainer wants a structured pass over pending changes.

## 1. Establish the review scope

Start from a clean tree (same as patch.md step 1):

```bash
git checkout main
git pull --ff-only
git status --short   # should be empty before review, or only intentional release files
```

Choose the diff base — usually the last release tag:

```bash
git fetch --tags
LAST_TAG="$(git describe --tags --abbrev=0)"
echo "Reviewing changes since $LAST_TAG"
git log --oneline "$LAST_TAG"..HEAD
git diff --stat "$LAST_TAG"..HEAD
```

For unreleased work on a branch, compare against `main`:

```bash
git diff --stat main...HEAD
git log --oneline main..HEAD
```

Read the full diff when the change set is small; otherwise prioritize high-risk paths (see section 4).

```bash
git diff "$LAST_TAG"..HEAD
git diff --check "$LAST_TAG"..HEAD   # whitespace errors; fix before release
```

## 2. Review goals

| Goal | Question |
|------|------------|
| **Correctness** | Does the change do what the commit/PR says? |
| **Breaking changes** | Will existing configs, commands, or installs stop working? |
| **Regressions** | Did we break auth, watch claims, worktrees, PR creation, or notifications? |
| **Polish** | Naming, error messages, logs, docs, tests — production quality? |
| **Security** | Secrets, shell injection, auth bypass, token leakage? |
| **Vulnerabilities** | Known CVEs in dependencies? Risky new packages or unsafe patterns in the diff? |
| **Release readiness** | Tests green, build works, user-facing docs updated? |

## 3. Automated checks (required)

Run and fix failures before approving the release:

```bash
npm ci                        # clean install from lockfile (matches CI)
npm run typecheck
npm test
npm run build
```

### Dependency vulnerabilities (required)

Audit production dependencies (what ships in the installed CLI):

```bash
npm audit --omit=dev
```

Audit all dependencies including dev tooling:

```bash
npm audit
```

**Release blockers:**

- Any **critical** or **high** severity finding in `npm audit --omit=dev` unless fixed or explicitly documented as an accepted risk in the sign-off (with CVE id, affected package, and mitigation plan).
- New or upgraded dependencies in `package.json` / `package-lock.json` without a quick sanity check (see section 4).

If `npm audit fix` is safe for the finding, prefer fixing over accepting risk. Do not run `npm audit fix --force` without reviewing breaking upgrades.

Optional but recommended when touching install/update or packaging:

```bash
autohealer config validate    # with a real or example autohealer.yml
```

If release signing key is available and packaging changed:

```bash
export AUTOHEALER_RELEASE_PRIVATE_KEY_PEM="$(cat /path/to/autohealer-release-private-key.pem)"
npm run release:package -- "$(node -p "require('./package.json').version")" darwin arm64
```

## 4. Vulnerability review (manual)

Review the diff for security issues automated tools miss.

### Dependency and supply chain

When `package.json` or `package-lock.json` changed:

- [ ] Why was each new or upgraded package added? No unnecessary dependencies.
- [ ] Prefer well-maintained packages with clear licenses (MIT-compatible for this repo).
- [ ] Native addons (`better-sqlite3`, etc.) still build on supported platforms (linux/darwin, arm64/x64).
- [ ] Lockfile-only changes match intentional `npm install` / `npm ci` — no hand-edited `package-lock.json`.
- [ ] Release bundle (`npm run release:package`) still produces expected artifacts if packaging deps changed.

```bash
git diff "$LAST_TAG"..HEAD -- package.json package-lock.json
```

### Secrets and credentials in the diff

**Release blocker** if any of these appear in committed source (not tests/fixtures with obvious fake values):

- [ ] API tokens, webhook URLs, private keys, `.pem` files, real emails/passwords.
- [ ] `.env`, `credentials.json`, or literal tokens in YAML (must use `${ENV_VAR}` — see `detect-inline-secrets.ts`).

```bash
# Scan the diff for common secret patterns (review every match)
git diff "$LAST_TAG"..HEAD | rg -i '(api[_-]?key|secret|token|password|private[_-]?key|BEGIN (RSA |OPENSSH |EC )?PRIVATE|webhook_url\s*:\s*https?://)' || true
```

Also confirm no secrets in release notes or example configs being committed.

### Application security (when relevant paths changed)

If the diff touches these areas, verify:

| Area | Check |
|------|--------|
| `src/utils/parse-command.ts`, `validation/` | Validation still rejects shell metacharacters (`&&`, `\|`, redirects). |
| `src/utils/redact.ts`, `collect-secrets.ts` | New log/notification paths redact tokens. |
| `src/auth/` | No broadened auth bypass; dev skip still requires both env vars. |
| `src/update/` | Download still verifies SHA256 + signature; no skip-verify shortcut added. |
| `src/repositories/git-auth.ts` | Tokens not persisted in git remotes or error messages. |
| `scripts/install.sh`, release workflow | No curl-to-bash pipe to untrusted URLs; install paths unchanged unexpectedly. |
| New `fetch()` / `exec` / `spawn` usage | URLs allowlisted or user-configured; no command injection from issue/config input. |

### Agent and worktree trust boundary

Unchanged product rule, but re-check when agent or worktree code changes:

- Agent CLIs remain **trusted** with write access to isolated worktrees.
- Instructions and issue content are treated as untrusted input for **logging and notifications** (redaction), not for sandbox escape.

Document any accepted vulnerability risk in the sign-off (section 8) with CVE, severity, and reason deferral is safe.

## 5. High-risk areas (manual review)

Scan the diff for touches in these paths and apply the checks below.

### Config and schema (`src/config/schema.ts`, `autohealer.example.yml`)

- [ ] New required YAML fields break existing `autohealer.yml` files?
- [ ] Defaults preserve behavior for configs that omit new keys?
- [ ] `autohealer config validate` still passes on `autohealer.example.yml`?
- [ ] Env var names documented in README, init templates, and example YAML?

### Run pipeline (`src/commands/execute-workflow-run.ts`, `builder-phase.ts`, `finalize-run.ts`)

- [ ] Manual `run` and `watch` still claim issues correctly in SQLite?
- [ ] `--force`, `--skip-review`, `--dry-run` behavior unchanged unless intentionally modified?
- [ ] Stale run expiry and duplicate-PR guards still enforced?
- [ ] Failure paths call `completeFailed` and do not leave orphan `started` rows?

### Issue providers (`src/providers/`)

- [ ] Normalized `Issue` shape unchanged or backward compatible?
- [ ] Watch queries, run labels/tags, and reference parsing still work for existing workflows?
- [ ] Issue follow-up (comments/thread replies) still best-effort and non-fatal?

### Repo providers and git (`src/repositories/`, `worktree-manager.ts`)

- [ ] Clone, fetch, worktree, commit, push, and draft PR flows intact?
- [ ] Git auth still uses temporary headers (no tokens in remote URLs)?
- [ ] Branch naming / cleanup behavior unchanged for existing workspaces?

### Agents and review (`src/agents/`, `src/review/`)

- [ ] Agent CLI invocation args unchanged for each `type` unless documented?
- [ ] Review parsing (`approved` / `rejected` / `needs_changes`) still robust?
- [ ] Builder race/sequential selection and fallback rules unchanged unless intended?

### Auth and entitlements (`src/auth/`)

- [ ] `run` and `watch` still require login + entitlement (except dev bypass)?
- [ ] `AUTOHEALER_SKIP_AUTH` alone still rejected without `AUTOHEALER_DEV_MODE=1`?
- [ ] Token refresh and 401/403 handling unchanged?

### State (`src/state/`)

- [ ] SQLite schema migrations not required, or migration path documented?
- [ ] `claimIssueForWatch` transaction semantics preserved?

### Notifications (`src/notifications/`)

- [ ] At least one notifier still required per workflow?
- [ ] Failures remain best-effort (do not abort core run)?

### Distribution and update (`src/update/`, `scripts/`)

- [ ] Install script and self-update verification (SHA256 + signature) intact?
- [ ] Version read from `package.json` / built artifact consistent?

## 6. Breaking-change checklist

Flag as **release blocker** unless called out in release notes and docs:

| Change type | Breaking? |
|-------------|-----------|
| Remove or rename CLI command/flag | Yes |
| Remove issue/repo provider | Yes |
| Change required config shape without default | Yes |
| Change env var name | Yes |
| Change SQLite semantics (dedup, stale window) | Often |
| Change default `builder_strategy`, timeouts, or review cycles | Often |
| Change PR title/body/label format | Usually no |
| Internal refactor, same behavior | No |
| New optional config field with default | No |
| New command flag (e.g. `--dry-run`) | No |

If anything is breaking, update:

- `docs/releases/<version>.md` (call out migration steps)
- Root `README.md` and `autohealer.example.yml`
- Public `../ui/app/docs/` for customer-facing changes

## 7. Polish pass

- [ ] Error messages are actionable (what failed + what to do next).
- [ ] Logs do not print secrets, tokens, or webhook URLs.
- [ ] No debug `console.log` or commented-out dead code in the diff.
- [ ] Tests cover new behavior and at least one failure path.
- [ ] Playbook updated: `docs/specs/` for shipped behavior, `docs/tasks/` for deferred work.
- [ ] No unrelated drive-by refactors mixed into the release.

## 8. Agent / maintainer sign-off

Before proceeding to [patch.md](./patch.md), produce a short review summary:

```markdown
## Pre-release review

**Scope:** vX.Y.Z since <tag>
**Verdict:** APPROVE | BLOCK

### Changes
- …

### Breaking / migration
- None | …

### Vulnerabilities
- None | `npm audit --omit=dev`: … (accepted risks: …)

### Risks accepted
- …

### Checks
- [x] npm ci, typecheck, test, build
- [x] npm audit --omit=dev (no unresolved critical/high)
- [x] diff reviewed (high-risk paths + secrets scan)
- [x] docs / release notes ready
```

**BLOCK** if any unchecked automated check fails, an unintended breaking change exists, unresolved **critical/high** dependency vulnerabilities in production deps, secrets in the diff, or security/auth/regression risk is unresolved.

---

When review is **APPROVE**, continue with [patch.md](./patch.md) starting at step 2 (bump version).
