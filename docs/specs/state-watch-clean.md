# State, watch, and clean (implemented)

## SQLite state

Database: `<work-dir>/state.db` (default `~/.autohealer/state.db`)  
Implementation: `src/state/run-store.ts`, schema in `src/state/schema.ts`

### runs table

| Column | Values | Notes |
|--------|--------|-------|
| `status` | `started`, `succeeded`, `failed` | |
| `workflow_name`, `issue_provider`, `issue_id`, `repo_name` | | Composite identity for dedup |
| `pull_request_url` | | Set on success |
| `selected_agent`, `review_cycles_used` | | Metadata |
| `failure_reason` | | Set on fail |
| `started_at`, `completed_at` | ISO datetime | |

Index: `(workflow_name, issue_id, repo_name)`.

Journal mode: WAL.

### Listing runs

`RunStore.listRuns({ workflowName?, status?, limit? })` — used by `autohealer runs list`. Default limit 20 (max 500). Newest `started_at` first.

### Claim semantics

`claimIssueForWatch()` — SQLite transaction:

1. `expireStaleStartedRuns()` — mark `started` older than `in_progress_stale_minutes` (default 720) as failed.
2. Reject if `findSuccessfulPullRequest()` returns URL.
3. Reject if fresh `started` row exists.
4. Insert new `started` row → return `runId`.

Used by both **watch** and **manual run** (unless `--force`).

### Stale run behavior

Stale runs get failure reason: `"Previous run expired after exceeding the in-progress stale window."`

Manual `--force` expires stale runs then starts fresh run — does **not** bypass existing successful PR.

## Watch mode

File: `src/commands/watch.ts`

Requirements:

- Workflow must have `issue.watch` configured.
- Local/cloud session check at watch start (not each poll).

Loop:

1. `listWatchCandidates()` via issue provider
2. For each candidate, `claimIssueForWatch()`
3. Skip with log if claim fails
4. `executeWorkflowRun({ runId: claim.runId, issueReference: issue.id })`
5. Sleep `intervalSeconds` unless `--once` or SIGINT/SIGTERM

CLI overrides (via `resolveWatchOptions`):

| Flag | Config field |
|------|--------------|
| `--interval` | `watch.interval_seconds` |
| `--limit` | `watch.limit` |
| `--query` | `watch.query` (Sentry, Jira, GitHub only) |

Discord watch does not support `--query`.

## Clean command

File: `src/commands/clean.ts`  
Engine: `WorktreeManager.cleanWorkspaces()`

```bash
autohealer clean [workflow] [--issue <id>] [--dry-run] [--repos]
```

Removes:

- Registered worktrees under `workspaces/`
- Local branches matching `autohealer/*`
- Empty parent directories

With `--repos`: deletes bare clones in `repos/` (full re-fetch next run).

Also invoked automatically when `cleanup_after_success: true` on workflow after successful PR.

## Work dir layout

```
~/.autohealer/
├── state.db
├── credentials.json
├── .env
├── install/              # self-update bundle (install script)
├── repos/                # bare clones
└── workspaces/           # active worktrees
    └── <workflow>/
        └── <issue-id>/
            └── <agent>-<instance>/
                └── .autohealer/
```

Override: `--work-dir` on `run`, `watch`, `clean`, `runs list`.
