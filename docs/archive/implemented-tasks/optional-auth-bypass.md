# Archived task: Local vs cloud login sessions

**Status:** Implemented — see [../../specs/auth-and-entitlements.md](../../specs/auth-and-entitlements.md)  
**Approach:** Session mode via `autohealer login --local` | `autohealer login [--cloud]` — **not** per-command flags or YAML auth toggles.

This file is a historical implementation plan. Current behavior lives in the spec linked above.

---

## Recommended UX (approved direction)

```bash
autohealer login              # cloud (default) — browser PKCE + entitlement
autohealer login --cloud      # same as above (explicit)
autohealer login --local      # local-only session — no account, no API calls

autohealer logout             # clears any session

autohealer run backend --issue 123    # needs local OR cloud session
# future cloud commands               # need cloud session only
```

| Session | How created | `run` / `watch` | Cloud features |
|---------|-------------|-----------------|----------------|
| None | — | Fail: prompt `login --local` or `login` | Fail |
| **Local** | `login --local` | OK (no entitlement API) | Fail: prompt `login` |
| **Cloud** | `login` / `login --cloud` | OK | OK (when entitled) |

### Why this beats `--no-login` on every run

- **One decision, stored** — not repeated flags or YAML.
- **Clear mental model** — "I logged in locally" vs "I logged in to Autohealer cloud".
- **Same code path** — `ensureAuthenticated()` reads session mode; no special cases in `run.ts` flags.
- **Upgrade path** — `autohealer login` upgrades local → cloud without changing workflows.

### Naming note

Avoid calling it "fake auth" in user-facing text. Prefer:

- `Logged in (local mode — cloud features unavailable)`
- `Logged in as user@example.com (cloud)`

---

## Session storage

Replace or extend `~/.autohealer/credentials.json` with a **discriminated union** (mode `600`):

### Local session

```json
{
  "mode": "local",
  "created_at": "2026-05-27T12:00:00.000Z"
}
```

No tokens. No `api_base_url`. No network on run.

### Cloud session (current shape + mode)

```json
{
  "mode": "cloud",
  "access_token": "ah_...",
  "refresh_token": "ahr_...",
  "expires_at": "ISO-8601",
  "api_base_url": "https://app.autohealer.com",
  "user": { "id": "...", "email": "...", "plan": "free" }
}
```

Migration: existing files without `mode` → treat as `"cloud"`.

Optional rename to `session.json` — only if worth breaking path docs; otherwise keep filename for compatibility.

---

## Auth API changes

### New helpers (`src/auth/`)

```typescript
export type SessionMode = "local" | "cloud";

export type StoredSession =
  | { mode: "local"; created_at: string }
  | { mode: "cloud"; /* existing StoredCredentials fields */ };

export async function loginLocal(workDir?: string): Promise<void>;
export async function ensureLocalOrCloudSession(workDir?: string): Promise<StoredSession>;
export async function ensureCloudSession(workDir?: string): Promise<CloudSession>;
export function sessionMode(session: StoredSession): SessionMode;
```

### `ensureLocalOrCloudSession` (for `run` / `watch`)

1. Dev bypass env → allow (unchanged).
2. Load session file.
3. No session → `NotAuthenticatedError` with message:
   `Run "autohealer login --local" for local-only use, or "autohealer login" for cloud.`
4. `mode: local` → return (skip entitlement).
5. `mode: cloud` → refresh if needed → `ensureEntitled()`.

### `ensureCloudSession` (future cloud commands)

1. Dev bypass → optional block or allow per feature policy.
2. Require `mode: cloud` + valid entitlement.
3. Local session → `NotAuthenticatedError`:
   `Cloud features require "autohealer login" (cloud account).`

---

## Command changes

### `login` (`src/commands/login.ts`)

Run `autohealer login --help` for self-explanatory flags and examples.

| Flag | Help summary |
|------|----------------|
| `--local` | Local-only mode — no browser, no cloud account; run/watch offline |
| `--cloud` | Cloud browser sign-in (default) |
| `--no-open` | Cloud only — print URL instead of opening browser |
| `--api-url` | Cloud only — override API base URL |

After standard option help, `addHelpText('after', …)` prints session mode summary and copy-paste examples.

Logic:

- `--local` → `loginLocal()` → success message for local mode.
- No flag or `--cloud` → existing PKCE flow.
- Mutually exclusive flags.

`init` quick-start could mention both paths in README, not auto-run login.

### `logout`

Remove session file regardless of mode.

### `doctor`

| State | Message |
|-------|---------|
| Local session | `Local mode — run/watch enabled; cloud features need autohealer login` |
| Cloud + entitled | `Logged in as email (plan)` |
| Cloud + not entitled | Existing inactive message |
| No session | `Not logged in — run autohealer login --local or autohealer login` |

### `run` / `watch`

Replace:

```typescript
await ensureAuthenticated(workDir);
await ensureEntitled(undefined, workDir);
```

With:

```typescript
await ensureLocalOrCloudSession(workDir);
```

No new flags on these commands.

---

## Flow diagram

```mermaid
flowchart TD
  L[autohealer login --local] --> S[(session.json)]
  C[autohealer login / --cloud] --> S
  S --> R[run / watch]
  R -->|local session| P[local pipeline]
  R -->|cloud session| P
  S --> CF[future cloud cmd]
  CF -->|local only| X[error: login cloud]
  CF -->|cloud + entitled| OK[cloud API]
```

---

## Files to change

| File | Change |
|------|--------|
| `src/auth/credentials.ts` | Discriminated union, load/save, migration |
| `src/auth/login-local.ts` | **New** — write local session |
| `src/auth/ensure-auth.ts` | `ensureLocalOrCloudSession`, `ensureCloudSession` |
| `src/auth/login-flow.ts` | Tag cloud sessions with `mode: cloud` |
| `src/commands/login.ts` | `--local` / `--cloud` flags |
| `src/commands/execute-workflow-run.ts` | Use `ensureLocalOrCloudSession` |
| `src/commands/watch.ts` | Same |
| `src/commands/doctor.ts` | Session mode messaging |
| `src/commands/logout.ts` | Clear union session |
| `tests/auth/*.test.ts` | Local/cloud paths |
| `README.md` | Public login docs |
| `docs/specs/auth-and-entitlements.md` | Update when shipped |

**Remove from scope:** `defaults.auth`, `--no-login`, `resolve-auth-mode.ts` (flag-based design).

---

## Test plan

| Case | Expect |
|------|--------|
| No session | `run` fails with helpful dual login message |
| `login --local` then `run` | Success without API mock |
| `login --local` then future cloud cmd | Fail, prompt cloud login |
| `login` (cloud) then `run` | Success with entitlement mock |
| Existing credentials.json (no mode) | Treated as cloud |
| `logout` | Clears local and cloud |
| Local session | No `fetch` to entitlements API |

---

## Migration

| User | Impact |
|------|--------|
| Already cloud-logged in | Add `mode: cloud` on next save, or infer on read |
| Never logged in | Must run `login --local` or `login` once (explicit opt-in) |
| Dev env bypass | Unchanged |

**Breaking change:** Users who relied on nothing (can't run today) get a new path via `login --local` — improvement, not regression.

---

## Open questions

1. **`login --local` requires no confirmation?** Optional `--yes` if worried about accidental local mode.
2. **Can cloud login overwrite local silently?** Yes — recommended (upgrade path).
3. **Local session expiry?** Probably no expiry; `logout` only.
4. **Rename file to `session.json`?** Defer unless strong reason.

---

## Acceptance criteria

- [x] `autohealer login --local` persists local session; `run`/`watch` work offline
- [x] `autohealer login` defaults to cloud PKCE flow
- [x] No `--no-login` / YAML auth mode
- [x] Cloud hook rejects local session with clear message
- [x] Doctor reflects mode
- [x] Tests + README updated

---

## Rejected alternative (archived)

Per-command `--no-login` / `defaults.auth: optional` — superseded by session-mode login. See git history of this file if needed.
