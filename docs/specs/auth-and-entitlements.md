# Auth and session modes (implemented)

Optional cloud API contract: [../cli-auth-api.md](../cli-auth-api.md)

## Overview

`run` and `watch` require a **CLI session** (local or cloud). Choose the mode at login:

```bash
autohealer login --help    # self-explanatory flags + examples

autohealer login           # cloud (default) — browser PKCE + entitlement
autohealer login --cloud   # same as above
autohealer login --local   # local-only — no account, no cloud API calls
autohealer logout          # clears either session
```

Open-source/local users should use `autohealer login --local`. This does not contact Autohealer cloud APIs.

Session file: `~/.autohealer/credentials.json` (mode `600`).

### Local session

```json
{ "mode": "local", "created_at": "ISO-8601" }
```

- Enables `run` / `watch` without network calls to Autohealer API.
- Cloud features (future) require cloud login.

### Cloud session

```json
{
  "mode": "cloud",
  "access_token": "ah_...",
  "refresh_token": "ahr_...",
  "expires_at": "ISO-8601",
  "api_base_url": "https://app.autohealer.com",
  "user": { "id", "email", "plan" }
}
```

Files without `"mode"` are treated as cloud (backward compatible).

## Pipeline auth

`ensureLocalOrCloudSession(workDir)` — used by `run` and `watch`:

1. Dev bypass env → skip
2. No session → `NotAuthenticatedError` with dual login hint
3. Local session → OK (no entitlement API)
4. Cloud session → refresh + `ensureEntitled()`

`ensureCloudSession(workDir)` — for future cloud commands; rejects local-only sessions.

## Login help

`autohealer login --help` documents:

- `--local`, `--cloud`, `--no-open`, `--api-url`
- Session mode summary and examples (via `addHelpText`)

## Development bypass

Requires **both** `AUTOHEALER_DEV_MODE=1` and `AUTOHEALER_SKIP_AUTH=1`. Not documented on public marketing site.

## Gated vs ungated

| Command | Session required |
|---------|------------------|
| `run`, `watch` | Local or cloud |
| `doctor` | No (reports session mode) |
| Future cloud commands | Cloud only |
| `init`, `config`, `clean`, `login`, `logout`, `update` | No |

## References

- [ADR-007](../decisions/007-optional-local-auth.md)
- Implementation notes: [../archive/run-dry-run.md](../archive/run-dry-run.md) (superseded for auth by session modes)
