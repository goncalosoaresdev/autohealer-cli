# Product overview (implemented)

Autohealer is a lightweight CLI that turns production issues into **draft pull requests** using **locally installed AI agent CLIs** (Codex, Claude, Cursor, OpenCode, Gemini, Copilot). It orchestrates issue providers, git isolation, agent execution, validation, review, PR creation, and notifications.

## Core value proposition

1. **Listen** — fetch or poll issues from Sentry, Discord forum, Jira Cloud, or GitHub Issues.
2. **Fix** — run one or more builder agents in isolated git worktrees.
3. **Validate** — run configured test commands (no shell).
4. **Review** — optional reviewer agents with up to N revision cycles.
5. **Ship** — push branch and open a draft PR on GitHub or Bitbucket.
6. **Notify** — Discord and/or Telegram on start, failure, and PR creation.

## Non-goals (v1)

- Autohealer does **not** install or bundle agent CLIs.
- Autohealer does **not** auto-merge PRs.
- Autohealer does **not** push directly to default branches (always feature branches).

## Session requirements

| Local or cloud session required | Ungated |
|---------------------------------|---------|
| `run`, `watch` | `init`, `config`, `clean`, `login`, `logout`, `update`, `doctor` (doctor reports auth status but does not require login to run) |

Open-source/local use should run `autohealer login --local`. Cloud login is optional and reserved for project-operated cloud features. Auth bypass for local dev requires **both** `AUTOHEALER_DEV_MODE=1` and `AUTOHEALER_SKIP_AUTH=1`. See [auth-and-entitlements.md](./auth-and-entitlements.md).

## End-to-end run flow

```mermaid
flowchart TD
  A[autohealer run/watch] --> B[loadConfig + resolveWorkflow]
  B --> C[ensureLocalOrCloudSession]
  C --> D[claimIssue / startRun in SQLite]
  D --> E[loadWorkflowIssue]
  E --> F[ensureRepository bare clone]
  F --> G[createWorktrees per builder instance]
  G --> H[Builder phase: race or sequential]
  H --> I[Validation on winner]
  I --> J[Review cycles optional]
  J --> K[commitAndPush + createDraftPullRequest]
  K --> L[Notifications + issue follow-up]
  L --> M[completeSuccess in SQLite]
```

## Key directories on disk

| Path | Purpose |
|------|---------|
| `~/.autohealer/repos/` | Cached bare git clones per repo |
| `~/.autohealer/workspaces/` | Per-run git worktrees |
| `~/.autohealer/state.db` | SQLite run history and watch claims |
| `~/.autohealer/credentials.json` | CLI OAuth tokens |
| `~/.autohealer/.env` | Global env defaults |
| `<worktree>/.autohealer/` | Per-agent contract files, logs, diffs |

Override work dir with `--work-dir`.

## External dependencies

| Dependency | Required for |
|------------|--------------|
| `git` | All runs |
| Agent CLI on PATH | Builder/reviewer execution |
| Provider tokens | Issue fetch + watch |
| Repo tokens | Clone, push, PR |
| Discord webhook and/or Telegram bot | Notifications (at least one per workflow) |
| Autohealer web app | Optional cloud login / future cloud features |

## Related user docs

- Root `README.md` — install, config examples, troubleshooting
- `autohealer.example.yml` — reference config
- `docs/cli-auth-api.md` — OAuth contract with Next.js app
- `docs/distribution.md` — release/install
