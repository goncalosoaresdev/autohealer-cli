# ADR-005: Security model

**Status:** Accepted

## Decisions

1. **Validation commands run without shell** — reject `&&`, `|`, redirects, subshells (`parse-command.ts`).
2. **Config inline secret scan** — raw YAML must use `${ENV_VAR}` placeholders, not literal tokens.
3. **Secret redaction** — tokens/webhooks redacted in logs, agent output tails, notifications, PR bodies where collected.
4. **SQLite claim transactions** — prevent duplicate watch/manual runs for same issue.
5. **Git auth via temporary headers** — tokens not stored in git remote URLs.
6. **Agent CLIs are trusted** — full write access within isolated worktree; user must trust config and repos.
7. **Auth bypass requires dual env vars** — prevent accidental production skip.

## Runtime limits (implemented)

- `agent_timeout_seconds` (default 1800)
- `validation_timeout_seconds` (default 600)

## References

- `src/utils/parse-command.ts`
- `src/config/detect-inline-secrets.ts`
- `src/utils/redact.ts`
