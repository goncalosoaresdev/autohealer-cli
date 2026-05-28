# Autohealer

Open-source CLI that turns production issues into draft pull requests using local AI agent CLIs.

Autohealer can run fully locally with `autohealer login --local`. Official cloud login and signed release channels are optional project-operated services.

It fetches an issue, runs one or more local agents in isolated git worktrees, validates the result, opens a draft pull request, and sends optional notifications.

## Requirements

- Node.js 20+
- git
- At least one supported agent CLI on `PATH`: Codex, Claude, Cursor, OpenCode, Gemini, or Copilot
- GitHub or Bitbucket credentials with repository and pull request access
- Credentials for your issue provider: Sentry, Discord, Jira, or GitHub Issues
- Discord webhook or Telegram bot for notifications

## Install

From source:

```bash
npm install
npm run build
npm link
autohealer login --local
```

Run without linking:

```bash
npm run dev -- <command>
node dist/cli.js <command>
```

Official signed release installer:

```bash
curl -fsSL https://cli.getautohealer.com/install.sh | bash
export PATH="$HOME/.autohealer/bin:$PATH"
autohealer login --local
```

Fallback GitHub installer:

```bash
curl -fsSL https://raw.githubusercontent.com/goncalosoaresdev/autohealer-cli/main/scripts/install.sh | bash
```

Official release archives are signed and verified by the installer. See [docs/distribution.md](docs/distribution.md).

## Quick Start

```bash
autohealer init
# Edit autohealer.yml and put tokens in ~/.autohealer/.env or shell exports
autohealer login --local
autohealer config validate
autohealer doctor
autohealer run backend --issue 123456789
```

Use `--dry-run` to run preflight checks without creating worktrees, branches, or pull requests:

```bash
autohealer run backend --issue 123456789 --dry-run
```

## Config

`autohealer.yml` is local and should stay out of git.

```yaml
version: 1

defaults:
  github_token: ${GITHUB_TOKEN}
  sentry_token: ${SENTRY_TOKEN}

agents:
  builder:
    type: codex
    goal: fix_issue
    instances: 1

  reviewer:
    type: codex
    goal: review_patch
    instances: 1

workflows:
  backend:
    issue:
      provider: sentry
      org: my-org
      project: backend-api
      watch:
        interval_seconds: 300
        query: is:unresolved
        limit: 10

    repo:
      provider: github
      name: my-org/backend-api
      branch: main

    agents: [builder, reviewer]

    validation:
      commands: [npm test]

    notify:
      discord:
        webhook_url: ${DISCORD_WEBHOOK_URL}
```

Environment variables load from shell exports, project `.env`, then `~/.autohealer/.env`.

Common variables: `GITHUB_TOKEN`, `BITBUCKET_TOKEN`, `BITBUCKET_USERNAME`, `SENTRY_TOKEN`, `JIRA_EMAIL`, `JIRA_TOKEN`, `DISCORD_BOT_TOKEN`, `DISCORD_WEBHOOK_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TEAMS_WEBHOOK_URL`.

Notification channels: configure one or more under `workflow.notify` — `discord`, `telegram`, and/or `teams` (Incoming Webhook or Workflow URL).

## Commands

| Command | Description |
|---------|-------------|
| `autohealer init` | Create starter config and env files |
| `autohealer login --local` | Create a local session without cloud login |
| `autohealer config validate` | Validate config |
| `autohealer doctor` | Check tools, config, and credentials |
| `autohealer run <workflow> --issue <id>` | Run one issue |
| `autohealer watch <workflow>` | Poll configured issues and run matching work |
| `autohealer clean [workflow]` | Remove local worktrees and workspace directories |
| `autohealer runs list` | List recent local runs |
| `autohealer update` | Update install-script releases |

Common flags:

```bash
--config <path>
--work-dir <path>
--dry-run
--skip-review
--force
```

## Security Notes

- Autohealer runs local agent CLIs and validation commands against repositories you choose.
- Keep `autohealer.yml`, `.env`, logs, and workspaces private.
- Store tokens in environment variables, not literal config values.
- Validation commands are executed directly; shell operators are rejected.
- Agent output and issue content should be treated as untrusted input.
- Local state lives under `~/.autohealer/` by default.

Report vulnerabilities through GitHub Security Advisories. See [SECURITY.md](SECURITY.md).

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines.

More docs:

- [Docs index](docs/README.md)
- [Distribution](docs/distribution.md)
- [Extending providers](docs/guides/extending-providers.md)
- [Extending agents](docs/guides/extending-agents.md)
