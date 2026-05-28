# Run pipeline (implemented)

Primary orchestrator: `src/commands/execute-workflow-run.ts`  
Builder/review: `src/commands/builder-phase.ts`, `src/review/review-cycle.ts`  
Finalize: `src/commands/finalize-run.ts`

## Entry points

| Command | File | Notes |
|---------|------|-------|
| `run` | `src/commands/run.ts` | Single issue; `--issue` required |
| `watch` | `src/commands/watch.ts` | Poll loop; requires `issue.watch` in config |

Both call `executeWorkflowRun()` with optional pre-claimed `runId` (watch only).

## ExecuteWorkflowRunInput

```typescript
{
  workflowName: string;
  issueReference: string;
  configPath: string;
  skipReview?: boolean;
  force?: boolean;
  workDir?: string;
  runId?: number;  // watch passes claimed id
}
```

Returns exit code `0` success, `1` failure.

## Phase 1 — Setup and auth

1. `loadConfig(configPath)` — YAML + env substitution.
2. `resolveWorkflow(config, workflowName)` — unknown workflow lists available names.
3. `ensureLocalOrCloudSession(workDir)` — local sessions skip cloud entitlement; cloud sessions refresh + check entitlement.
4. `RunStore.open(resolveStateDatabasePath(workDir))`.
5. `requireRepoCredentials()` — fail early with env hint.

## Phase 2 — Issue claim and load

**Manual run (`runId === undefined`, no `--force`):**

- `runStore.claimIssueForWatch()` — atomic transaction:
  - Expire stale `started` runs older than `in_progress_stale_minutes`.
  - Block if successful PR exists for same workflow + issue + repo.
  - Block if non-stale `started` run exists.
  - Else insert `started` row and return `runId`.

**Manual run with `--force`:**

- `expireStaleStartedRunsForIssue()` then `startRun()` without checking in-progress.

**Watch run:**

- Claim happens in `watch.ts` before calling `executeWorkflowRun({ runId })`.
- Inside execute, claim is skipped when `runId` is provided.

**Issue load:**

- `loadWorkflowIssue({ workflow, defaults, issueReference, force })` via `issue-service.ts`.
- Validates run label/tag unless `--force` (provider-specific).
- Sends `runNotifier.sendRunStarted()` after claim.

## Phase 3 — Repository prepare

1. `resolveBaseBranch(repo, credentials)` — config branch → API default → `main`.
2. `WorktreeManager.ensureRepository()` — bare clone under `~/.autohealer/repos/`, fetch base branch.
3. Timer lap: `git_fetch`.

## Phase 4 — Builder phase (`executeBuilderPhase`)

### Worktree creation

One worktree per builder instance:

```
~/.autohealer/workspaces/<workflow>/<issue>/<agent>-<instance>/
Branch: autohealer/<workflow>/<issue>/<agent>-<instance>
```

Created from cached bare clone at `origin/<baseBranch>`.

### Builder task collection

- Iterate `workflow.agents`; skip agents with `goal: review_patch`.
- Expand `instances` count per builder agent.

### Builder execution strategies

**Race** (`runBuilderRace` in `src/agents/builder-race.ts`):

- All builders run in parallel.
- First candidate with exit 0 + changes + passing validation becomes speculative winner.
- Aborts other builders via `AbortController`.
- Tie-break in final selection: smallest diff byte size, then `completedOrder`.

**Sequential** (`runBuilderSequential`):

- Run builders one at a time; stop after first validated winner.

### Validation during race

In race mode, validation may run **during** the race on the speculative winner (`validateCandidate` callback). If no speculative path, validation runs once on selected candidate after selection.

### Fallback agents

If no eligible primary candidate and agent has `fallback`:

- Retry failed instances with fallback **type** (same name, goal, worktree).
- Fallback triggers on non-zero exit or no changes — not on validation/review failure.

### Review (unless `--skip-review`)

See [agents-and-review.md](./agents-and-review.md). Up to `max_review_cycles`:

1. Parallel reviewers on selected worktree.
2. All must `approved` to pass.
3. On `needs_changes`, builder revision in same worktree with feedback in instructions.
4. On `rejected` or max cycles exceeded → fail run, no PR.

## Phase 5 — Duplicate PR guard

Before finalize, `findSuccessfulPullRequest()` — blocks if another succeeded run already has PR URL (race between parallel processes).

## Phase 6 — Finalize (`finalizeSuccessfulRun`)

1. `commitAndPush` — unstages `.autohealer`, commit message `[autohealer] Fix <provider> issue <id>`, push with `--force-with-lease`.
2. `pullRequestClient.createDraftPullRequest()` — GitHub or Bitbucket.
3. Discord/Telegram PR notification (best-effort).
4. Issue follow-up: comments/thread replies (best-effort).
5. `completeSuccess` in SQLite with PR URL, selected agent, review cycles.
6. Optional `cleanup_after_success` → `cleanWorkspaces` for that issue.

## Dry run (`--dry-run`)

Manual `run` only. Branch inserted after `loadWorkflowIssue`, before `createRunNotifier` and SQLite claim.

**Performs (read-only):**

- Local/cloud session checks
- Credential and issue validation
- `shouldSkipIssueForWatch()` blocker checks (no `claimIssueForWatch`)
- `resolveBaseBranch()` via repo API
- Prints plan via `executeDryRunWorkflow()` in `run-dry-run-plan.ts`

**Skips:** SQLite writes, git clone/fetch/worktrees, agents, notifications, PRs.

**Blockers:** Same as manual run — existing PR always fails; in-progress fails unless `--force`.

Implementation: `planWorktreeLayout()` shared with `WorktreeManager.createWorktree()`.

## Failure handling

- `runNotifier.failRun()` on builder/review/validation failures — notifies Discord/Telegram + issue follow-up.
- `runStore.completeFailed(runId, reason)` always called for claimed runs.
- Uncaught errors: fail notification + `completeFailed`.

## Timing

`createRunTimer(info)` records laps: issue fetch, git_fetch, git_worktrees, builders_*, validation, review, pr. Prints summary at end.

## Flags reference

| Flag | Effect |
|------|--------|
| `-c, --config` | Config path (default `autohealer.yml`) |
| `--work-dir` | Override `~/.autohealer` |
| `--skip-review` | Skip reviewer agents |
| `--force` | Bypass in-progress lock (not existing PR) |
| `--dry-run` | Preflight + planned run output; no side effects (`run` only) |
| `--issue` | Issue id or URL (`run` only) |

Watch adds: `--once`, `--interval`, `--limit`, `--query` (provider-dependent).
