# Implemented task archive

Historical task plans and completed roadmap items. Do not use this directory as the source of truth for current behavior; read `docs/specs/` first.

## Completed roadmap items

- Sentry, Discord forum, Jira, GitHub Issues providers
- GitHub + Bitbucket repo providers
- Discord + Telegram + Teams notifications
- Multi-agent types (codex, claude, cursor, opencode, gemini)
- Review cycles + fallback agents
- SQLite watch claims + stale run expiry
- CLI auth + entitlements
- Self-update + signed releases
- GitHub PR labels (`autohealer`, `ai-fix`)
- Agent/validation timeouts
- Builder sequential strategy + concurrency cap
- Run history CLI (`autohealer runs list`) — see [../../specs/cli-commands.md](../../specs/cli-commands.md)
- Local vs cloud login sessions — see [../../specs/auth-and-entitlements.md](../../specs/auth-and-entitlements.md)

## Archived task plans

- [`autohealer runs list`](./runs-list-command.md)
- [Microsoft Teams notification channel](./teams-notification-channel.md)
- [Local vs cloud login sessions](./optional-auth-bypass.md)
