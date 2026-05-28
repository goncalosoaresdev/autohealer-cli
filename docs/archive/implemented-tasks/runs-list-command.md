# Archived task: `autohealer runs list`

**Status:** Implemented — see [../../specs/cli-commands.md](../../specs/cli-commands.md#runs-list) and [../../specs/state-watch-clean.md](../../specs/state-watch-clean.md#listing-runs)
**Roadmap:** Completed (v0.1.15)
**Depends on:** Existing SQLite state — [../../specs/state-watch-clean.md](../../specs/state-watch-clean.md)

This file is a historical implementation plan. Current behavior lives in the specs linked above.

---

## Goal

Expose run history stored in `~/.autohealer/state.db` so operators can debug `watch` and `run` without opening SQLite manually. Read-only; no changes to claim semantics or the run pipeline.

---

## User-facing UX

```bash
autohealer runs list
autohealer runs list --workflow backend
autohealer runs list --status failed --limit 10
autohealer runs list --work-dir ~/.autohealer
```

### Command tree

| Command | Description |
|---------|-------------|
| `runs list` | Print recent rows from the `runs` table |

Defer for later (not v0.1.15):

- `runs show <id>` — single-run detail
- JSON output (`--json`)
- `--issue <id>` filter

### Example output

Human-readable fixed-width table on stdout (newest first):

```text
ID   WORKFLOW  STATUS     ISSUE        REPO                    STARTED (UTC)       PR
12   backend   succeeded  121148893    goncalosoaresdev/sandora  2026-05-27 19:02:11  https://github.com/.../pull/42
11   backend   failed     121148800    goncalosoaresdev/sandora  2026-05-27 18:55:03  —
10   backend   started    121148700    goncalosoaresdev/sandora  2026-05-27 18:50:00  —
```

Rules:

- Use `—` (or `-`) when `pull_request_url` is null.
- Truncate long PR URLs for display (e.g. max 48 chars + `…`) but keep full URL out of table; optional second line or `runs show` later.
- On empty result: `info("No runs found.")` and exit 0.
- On missing DB file: create empty behavior — `RunStore.open` creates DB; list returns empty (same as no rows).

### Auth

**No login required.** Same as `clean` — reads local work dir only. Do not call `ensureAuthenticated()`.

### Exit codes

| Code | When |
|------|------|
| `0` | Success (including empty list) |
| `1` | Invalid flags, invalid `--status`, SQLite open failure |

---

## Flags

| Flag | Type | Default | Notes |
|------|------|---------|-------|
| `--workflow <name>` | string | all | Filter `workflow_name` |
| `--status <status>` | enum | all | `started` \| `succeeded` \| `failed` |
| `--limit <n>` | integer | `20` | Max rows; clamp 1–500 |
| `--work-dir <path>` | string | `~/.autohealer` | Same default as `run` / `watch` / `clean` |

Do **not** add `-c, --config` for v1 — listing is work-dir scoped, not config-scoped.

---

## Data layer

### Existing types

`src/state/run-store.ts` — `RunRecord`, `RunStatus`, `resolveStateDatabasePath(workDir)`.

### New API (RunStore)

```typescript
export type ListRunsFilter = {
  workflowName?: string;
  status?: RunStatus;
  limit?: number;
};

// RunStore method
listRuns(filter: ListRunsFilter = {}): RunRecord[];
```

SQL (newest first):

```sql
SELECT * FROM runs
WHERE (? IS NULL OR workflow_name = ?)
  AND (? IS NULL OR status = ?)
ORDER BY started_at DESC, id DESC
LIMIT ?;
```

- Default `limit`: 20.
- Use existing `mapRunRow()`.
- No new indexes required for MVP (`idx_runs_issue` is enough at current scale).

### Command module

| File | Responsibility |
|------|----------------|
| `src/commands/runs.ts` | `registerRunsCommand(program)` — parent `runs`, subcommand `list` |
| `src/cli.ts` | `registerRunsCommand(program)` |

Pattern: mirror `config` parent + `validate` child in `src/commands/config.ts`.

```typescript
export function registerRunsCommand(program: Command): void {
  const runs = program.command("runs").description("Inspect local run history (SQLite).");
  runs
    .command("list")
    .description("List recent workflow runs from state.db.")
    // flags + action
}
```

Action flow:

1. Parse and validate flags (`--status` enum, `--limit` positive integer).
2. `const workDir = options.workDir ?? defaultWorkDir()` from `execute-workflow-run.ts`.
3. `const store = RunStore.open(resolveStateDatabasePath(workDir))`.
4. `try { const rows = store.listRuns({ ... }); printRunsTable(rows); } finally { store.close(); }`.

### Formatting

Add `formatRunsTable(rows: RunRecord[]): string[]` in `runs.ts` or `src/state/format-runs.ts` if table logic grows. Keep v1 inline in command file unless tests need sharing.

Column widths: pick sensible mins; ellipsize `repo_name` and PR URL.

---

## Tests

| File | Cases |
|------|-------|
| `tests/state/run-store.test.ts` (extend) or `tests/state/list-runs.test.ts` | `listRuns` filter by workflow, status, limit, sort order |
| `tests/commands/runs-list.test.ts` | Commander invokes list; empty DB; invalid `--status` exits 1 |

Use `RunStore.inMemory()` — no filesystem.

Optional: integration test with temp work dir + `RunStore.open` if command test needs E2E.

---

## Documentation updates (on ship)

Move this task to implemented docs:

1. [../../specs/cli-commands.md](../../specs/cli-commands.md) — add `runs list` to command table and section.
2. [../../specs/state-watch-clean.md](../../specs/state-watch-clean.md) — link `listRuns` under SQLite state.
3. [../../../README.md](../../../README.md) — one line under commands if other commands are listed.
4. [../../tasks/roadmap.md](../../tasks/roadmap.md) — move item to **Completed**.
5. Public `../ui/app/docs/` — only if user-facing CLI docs list commands.
6. Delete or mark **Implemented** at top of this file with link to specs.

---

## Non-goals (v0.1.15)

- Mutating runs (cancel, delete, retry)
- Filtering by `repo_name` or `issue_id` (add later if needed)
- Watching live tail / follow mode
- Remote/cloud run history

---

## Implementation checklist

- [x] `RunStore.listRuns()` + unit tests
- [x] `src/commands/runs.ts` with `registerRunsCommand`
- [x] Wire `src/cli.ts`
- [x] `tests/commands/runs-list.test.ts`
- [x] Update playbook specs (section above)
- [x] Release note in `docs/releases/0.1.15.md`

---

## Related code (today)

| Area | File |
|------|------|
| Schema | `src/state/schema.ts` |
| Store | `src/state/run-store.ts` |
| Work dir default | `src/commands/execute-workflow-run.ts` → `defaultWorkDir()` |
| Watch claims | `claimIssueForWatch`, `findSuccessfulPullRequest` — unchanged |
