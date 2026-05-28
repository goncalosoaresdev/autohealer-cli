# Architecture (implemented)

## Tech stack

| Layer | Choice | Location |
|-------|--------|----------|
| Runtime | Node.js ≥20, ESM | `package.json` `"type": "module"` |
| Language | TypeScript | `src/`, `tsconfig.json` |
| CLI | Commander | `src/cli.ts` |
| Config | YAML + Zod | `src/config/` |
| State | SQLite (better-sqlite3, WAL) | `src/state/` |
| GitHub API | Octokit | `src/repositories/github/` |
| Bitbucket API | fetch REST 2.0 | `src/repositories/bitbucket/` |
| Build | tsup → `dist/cli.js` | `npm run build` |
| Tests | Vitest | `tests/` |

Bootstrap loads env before Commander parses argv: `src/bootstrap/env.ts` (imported first in `cli.ts`).

## Module map

```
src/
├── cli.ts                 # Command registration + update hint
├── bootstrap/env.ts       # dotenv load order
├── paths.ts               # defaultWorkDir() → ~/.autohealer
├── version.ts             # readCliVersion()
├── commands/              # Commander handlers
│   ├── execute-workflow-run.ts   # Main orchestrator
│   ├── builder-phase.ts          # Builders + validation + review entry
│   ├── review-phase.ts           # Parallel reviewers
│   ├── finalize-run.ts           # Commit, push, PR, notify
│   ├── run.ts, watch.ts, clean.ts, init.ts, config.ts, doctor.ts
│   ├── login.ts, logout.ts, update.ts
│   └── run-helpers.ts, run-notifications.ts
├── config/                # Load, validate, resolve workflow options
├── core/issue.ts          # Normalized Issue type
├── providers/             # Issue sources (registry pattern)
├── repositories/          # Git + PR providers (registry pattern)
├── agents/                # Agent CLI invocation + contract
├── review/                # Patch selection, review cycles, decisions
├── validation/            # Safe command execution
├── notifications/         # Discord + Telegram channels
├── state/                 # RunStore + SQLite schema
├── auth/                  # PKCE login, tokens, entitlements
├── update/                # Self-update from R2/GitHub releases
├── init/                  # init command file templates
├── doctor/                # API connectivity checks
└── utils/                 # command, redact, timing, concurrency, parse-command
```

## Design patterns

### Registry pattern for extensibility

**Issue providers** — `src/providers/registry.ts`:

```typescript
const ISSUE_PROVIDER_DEFINITIONS: Record<IssueProvider, IssueProviderDefinition> = {
  sentry, discord, jira, github
};
```

**Repo providers** — `src/repositories/registry.ts`:

```typescript
const REPO_PROVIDER_DEFINITIONS: Record<RepoProvider, RepoProviderDefinition> = {
  github, bitbucket
};
```

**Notification channels** — `src/notifications/registry.ts`:

```typescript
const NOTIFICATION_CHANNELS = [discordNotificationChannel, telegramNotificationChannel];
```

Commands must **not** branch on provider IDs; they call `issue-service.ts`, `repo-service.ts`, and notification registry helpers.

### Workflow-first configuration

One workflow = one `issue` block + one `repo` block + agent list + notify + optional validation. Global `agents` are referenced by name. See [config-schema.md](./config-schema.md).

### Normalized domain model

External APIs map to `Issue` (`src/core/issue.ts`) before pipeline processing. Provider-specific data stays in `issue.metadata`.

### Orchestration vs provider logic

| Layer | Responsibility |
|-------|----------------|
| `execute-workflow-run.ts` | Auth, state, repo ensure, delegate phases |
| `builder-phase.ts` | Worktree prep, builder race/sequential, validation, review |
| `finalize-run.ts` | Git commit/push, PR, side effects |
| Provider `definition.ts` | Fetch, watch, doctor, follow-up, credentials |

## Concurrency model

- **Builders:** parallel in `race` mode; first validated winner aborts others via `AbortSignal`.
- **Builders:** sequential in `sequential` mode; stops after first validated winner.
- **Reviewers:** always parallel within a cycle (`executeReviewPhase`).
- **Global cap:** `max_concurrent_agents` via `AgentRunner` + `createAgentConcurrencyLimiter`.

## Error handling conventions

- Command handlers set `process.exitCode`; top-level catch prints `Error: …` and exit 1.
- Side effects (notifications, Jira/GitHub comments) are best-effort; failures log but do not abort PR creation after success.
- Secrets redacted via `collectRunSecrets` + `redactSecrets` before logs/notifications.

## File naming conventions

- ESM imports use `.js` extension in TypeScript sources.
- Provider folders: `src/providers/<name>/definition.ts` + implementation files.
- Tests mirror source: `tests/providers/jira/definition.test.ts`.

## Extension checklist (new feature)

1. Update Zod schema if config changes (`src/config/schema.ts`).
2. Add/update provider or channel definition + registry entry.
3. Wire through `issue-service` / `repo-service` / notifications — not commands.
4. Add unit tests + update `autohealer.example.yml` and root `README.md`.
5. Update this playbook under `docs/specs/` (implemented) or `docs/tasks/` (deferred).
