# Testing and development (implemented)

## Commands

```bash
npm install
npm run dev -- <command>     # tsx src/cli.ts
npm test                     # vitest run
npm run typecheck            # tsc --noEmit
npm run build                # production bundle
```

Run built CLI: `node dist/cli.js <command>` or `npm link`.

## Test layout

Mirror `src/` under `tests/`:

| Area | Example tests |
|------|---------------|
| Config | `schema.test.ts`, `validate-config-secrets.test.ts` |
| Pipeline | `execute-workflow-run.test.ts`, integration test |
| Agents | `agent-runner.test.ts`, per-provider agent tests |
| Providers | `sentry-provider.test.ts`, `jira-provider.test.ts`, etc. |
| Repos | `worktree-manager.test.ts`, `bitbucket-client.test.ts` |
| Review | `review-cycle.test.ts`, `patch-selection.test.ts` |
| State | `run-store.test.ts` |
| Auth | `login-flow.test.ts`, `ensure-auth.test.ts` |
| Update | `update.test.ts`, `platform.test.ts` |

## Testing conventions

Project conventions:

- Unit tests for meaningful features; mock external APIs and agent CLIs.
- Test failure paths, not only happy paths.
- No real Sentry/GitHub/Discord in unit tests — use fixtures and injected `fetch`/`CommandRunner`.
- Config parsing thoroughly covered.

## Dependency injection points

| Component | Inject via |
|-----------|------------|
| Shell commands | `CommandRunner` param on `WorktreeManager`, `AgentRunner`, `ValidationRunner` |
| HTTP | `fetch` in doctor checks and provider tests |
| SQLite | `RunStore.inMemory()` |
| Review phase | `runReview` override in `ReviewCycleInput` |

## Integration test

`tests/commands/execute-workflow-run.integration.test.ts` — end-to-end with mocks.

## Local dev without web app

```bash
export AUTOHEALER_DEV_MODE=1
export AUTOHEALER_SKIP_AUTH=1
export AUTOHEALER_API_URL=http://localhost:3000  # optional for login testing
```

## Pre-release checklist

See [../patch.md](../patch.md) and [../review.md](../review.md): review first, then typecheck, test, build, optional `release:package` dry-run.

## Adding tests for new features

1. Place test next to domain (`tests/providers/foo/`).
2. Use vitest `describe`/`it` patterns from existing files.
3. Prefer testing public functions on definitions and pure helpers.
4. For commands, test extracted functions (e.g. `executeWorkflowRun`) over full CLI spawn when possible.
