# Configuration schema (implemented)

Source of truth: `src/config/schema.ts` (Zod). Example: `autohealer.example.yml`.

## Top-level shape

```yaml
version: 1          # literal 1 only
defaults: { ... }   # global defaults
agents: { ... }     # named agent definitions
workflows: { ... }  # named workflows
```

## Defaults block

| Field | Type | Default | Purpose |
|-------|------|---------|---------|
| `github_token` | string? | — | GitHub API + git |
| `bitbucket_token` | string? | — | Bitbucket API + git |
| `bitbucket_username` | string? | — | Required for app passwords |
| `sentry_token` | string? | — | Sentry API |
| `discord_bot_token` | string? | — | Discord forum provider |
| `jira_email` | string? | — | Jira Basic auth |
| `jira_token` | string? | — | Jira API token |
| `max_review_cycles` | int+ | 3 | Review loop limit |
| `agent_timeout_seconds` | int+ | 1800 | Per agent invocation |
| `validation_timeout_seconds` | int+ | 600 | Per validation command |
| `builder_strategy` | `race` \| `sequential` | `race` | Builder parallelism |
| `max_concurrent_agents` | int+? | unlimited | Cap agent CLI processes |

Workflow-level fields override defaults for `max_review_cycles`, timeouts, `builder_strategy`, `max_concurrent_agents`.

## Agents block

```yaml
agents:
  builder:
    type: codex | claude | cursor | opencode | gemini
    fallback: <same enum>?     # optional secondary type
    goal: fix_issue            # or review_patch for reviewers
    instances: 1               # positive int, default 1
```

- Agents with `goal: review_patch` are reviewers; all others are builders.
- Workflow `agents:` array lists which named agents participate (builders + reviewers).

## Workflow block

```yaml
workflows:
  backend:
    issue: { provider: ..., ... }
    repo: { provider: github|bitbucket, name: owner/repo, branch?: main }
    agents: [builder, reviewer]
    notify:
      discord: { webhook_url: ... }   # at least one of discord/telegram/teams
      telegram: { bot_token, chat_id }
      teams: { webhook_url: ... }
    validation:
      commands: [npm test]            # optional, default []
    max_review_cycles: 3              # optional override
    agent_timeout_seconds: 1800
    validation_timeout_seconds: 600
    cleanup_after_success: false      # default false
    builder_strategy: race
    max_concurrent_agents: 2
```

Super-refine validation: every agent name in `workflow.agents` must exist in `config.agents`.

## Issue provider schemas

### Sentry (`provider: sentry`)

| Field | Required | Notes |
|-------|----------|-------|
| `org`, `project` | yes | Sentry org/project slugs |
| `token` | no | Falls back to `defaults.sentry_token` |
| `watch.query` | default `is:unresolved` | Sentry search syntax |
| `watch.limit` | default 10 | |
| `watch.interval_seconds` | default 300 | |
| `watch.in_progress_stale_minutes` | default 720 | SQLite stale run window |

### Discord forum (`provider: discord`)

| Field | Required | Notes |
|-------|----------|-------|
| `guild_id`, `forum_channel_id` | yes | |
| `token` | no | `defaults.discord_bot_token` |
| `run_tag` | default `autohealer` | Forum tag for watch + manual gating |
| `thread_replies` | default true | Bot posts in thread |
| `watch.limit`, `watch.interval_seconds`, `watch.in_progress_stale_minutes` | | No `watch.query` |

### Jira Cloud (`provider: jira`)

| Field | Required | Notes |
|-------|----------|-------|
| `site` | yes | Subdomain (`mycompany` → `mycompany.atlassian.net`) |
| `project` | yes | Project key |
| `email`, `token` | no | `defaults.jira_email`, `defaults.jira_token` |
| `run_label` | default `autohealer` | Required on issues unless `--force` |
| `issue_comments` | default true | ADF comments on run events |
| `stacktrace_field` | no | Custom field for stack traces |
| `watch.query` | optional JQL | Default derived from project + label |

### GitHub Issues (`provider: github`)

| Field | Required | Notes |
|-------|----------|-------|
| `name` | no | `owner/repo`; can inherit from workflow repo |
| `token` | no | `defaults.github_token` |
| `run_label` | default `autohealer` | |
| `issue_comments` | default true | |
| `watch.query` | optional | Extra search qualifiers |

## Repo provider schemas

### GitHub

```yaml
repo:
  provider: github
  name: owner/repo
  branch: main    # optional; else API default branch, else "main"
  token: ${GITHUB_TOKEN}  # optional override
```

### Bitbucket

```yaml
repo:
  provider: bitbucket
  name: workspace/repo_slug
  branch: main
  token: ${BITBUCKET_TOKEN}
  username: ${BITBUCKET_USERNAME}  # omit for repository access tokens
```

## Environment variable resolution

Priority (highest first):

1. Shell environment
2. `./.env` in current working directory
3. `~/.autohealer/.env`

Loader: `src/config/load-env.ts`. Placeholders `${VAR}` in YAML are substituted during load.

## Validation commands

`autohealer config validate`:

1. Parse YAML + Zod schema (`validate-config.ts`).
2. Scan **raw YAML** for inline secrets (`detect-inline-secrets.ts`) — `${ENV_VAR}` placeholders are allowed; resolved `.env` values are not scanned.

## Init behavior

`autohealer init` creates `autohealer.yml`, `~/.autohealer/.env`, project `.env.example`. Existing files skipped unless `--force`.

`autohealer config env init` creates/refreshes global `~/.autohealer/.env` only.
