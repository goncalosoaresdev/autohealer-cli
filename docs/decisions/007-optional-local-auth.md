# ADR-007: Session modes — local vs cloud login

**Status:** Implemented
**Supersedes:** Mandatory cloud auth on all `run`/`watch`; per-command `--no-login` approach (rejected)

## Context

Today `autohealer run` and `autohealer watch` require browser login and an active cloud entitlement. Dev bypass via env vars is not suitable for end users.

The product will add **cloud features** that need a real account. The **local pipeline** should work without cloud API access, but users should opt in explicitly via login — not hidden config flags or per-run overrides.

## Decision

1. **Two session modes**, chosen at login time:
   - **`autohealer login --local`** — writes a **local session** (no API tokens, no network). Satisfies auth for `run` / `watch` only.
   - **`autohealer login`** or **`autohealer login --cloud`** — **cloud session** (PKCE + entitlement). Default for bare `login`. Required for cloud features.

2. **No per-command auth flags** on `run` / `watch`. Mode is stored in the session file until `logout`.

3. **Cloud features** (future) call `ensureCloudSession()` — reject local-only sessions with a clear message to run `autohealer login`.

4. **No silent phone-home** — local mode never calls entitlement API.

5. **Dev bypass** — `AUTOHEALER_DEV_MODE=1` + `AUTOHEALER_SKIP_AUTH=1` unchanged for engineers; not public docs.

## Non-goals

- Removing `login` / `logout`
- Weakening cloud API security
- YAML `defaults.auth` or `--no-login` on every run

## Consequences

- One-time setup: self-host users run `autohealer login --local` once (or after logout).
- SaaS users run `autohealer login` (cloud default).
- `doctor` shows session mode clearly.
- `credentials.json` becomes a discriminated union or is renamed to `session.json` (implementation detail in task doc).

## References

- Implementation: [../specs/auth-and-entitlements.md](../specs/auth-and-entitlements.md)
- Original task plan: [../archive/implemented-tasks/optional-auth-bypass.md](../archive/implemented-tasks/optional-auth-bypass.md)
