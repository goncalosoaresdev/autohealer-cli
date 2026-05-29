# Task: Pull Request Watch and Follow-Up Integration

**Status:** Planned  
**Depends on:** [specs/run-pipeline.md](../specs/run-pipeline.md), [specs/state-watch-clean.md](../specs/state-watch-clean.md)

## Goal

Extend the `autohealer watch` command to support polling for active Pull Requests that have unresolved review comments or failed checks (CI/CD), and automatically trigger the PR follow-up/babysitting workflow (`executePullRequestFollowUp`) on them. 

This enables the operator to run a single `watch` process that monitors both incoming issues (to create new PRs) and existing PRs (to revise and push follow-up commits).

---

## In-Depth Approach Review

### 1. Architectural Strategy
We have two main approaches to structure this feature:

* **Approach A: Unified watch command with separate sub-loops (Recommended)**
  * **How it works:** We add a new `pull_request` configuration block under each workflow. The `watch` command triggers two concurrent or sequential pollers: one for issues (`pollWorkflowIssues`) and one for pull requests (`pollWorkflowPullRequests`).
  * **Why it's best:** It maintains a clean separation of concerns. The issue pipeline (`executeWorkflowRun`) and pull request follow-up pipeline (`executePullRequestFollowUp`) remain independent, but the orchestrator handles both candidates.
* **Approach B: Treat pull requests as a special issue provider**
  * **How it works:** We represent PRs as a pseudo-issue provider (e.g. `issue.provider: github-prs`).
  * **Why we rejected it:** Forcing pull requests into the issue pipeline would require complex, error-prone branching inside `executeWorkflowRun` to handle git checkouts of existing branches instead of cached master clones, and pushing updates instead of creating new draft PRs.

### 2. Configuration Design
To enable PR watching, we will add a `pull_request` configuration block to the workflow schema.

```yaml
workflows:
  backend-api:
    issue:
      provider: sentry
      watch:
        interval_seconds: 300
    repo:
      provider: github
      name: my-org/backend-api
    pull_request:
      watch:
        interval_seconds: 300
        in_progress_stale_minutes: 720
        ping_hours: 24
        limit: 10
        only_autohealer_branches: true
        query: "author:app/autohealer-bot"
```

* **`interval_seconds`**: Polling frequency for PRs.
* **`in_progress_stale_minutes`**: Time window after which a locked PR run is considered expired.
* **`ping_hours`**: The threshold of hours an unmerged, successful PR can be open before Autohealer comments to nudge reviewers.
* **`limit`**: Maximum number of PRs checked per poll cycle.
* **`only_autohealer_branches`**: If true (default), only follow up on PRs whose head branch starts with `autohealer/`. Non-autohealer branches are ignored unless running manually with `--force`.
* **`query`**: Optional provider-specific search qualifier (e.g. GitHub search qualifiers like `author:app/autohealer-bot` or Bitbucket `q` expressions). If provided, it overrides `only_autohealer_branches` branch-prefix checks and lets you filter candidate PRs dynamically via the API.

### 3. Concurrency and Safety
* **Database Locking:** We leverage the existing `ClaimPullRequestForFollowUpResult` and `claimPullRequestForFollowUp(...)` on `RunStore` to ensure no two parallel watch tasks attempt to run a builder on the same PR.
* **Fork Safety:** Open PRs from forks are automatically skipped to prevent running untrusted user code/tests locally.

### 4. Database Schema Polymorphism & Migration Path
To support both issues and pull requests polymorphically and cleanly in the `runs` table, we will replace the issue-centric columns with polymorphic columns.

#### 4.1 Column Mapping & Polymorphism
We map and rename the columns as follows:
* `issue_id` &rarr; `target_id` (generic string, stores issue ID or pull request number).
* `issue_provider` &rarr; `target_provider` (generic string, stores issue provider or repo provider).
* `source` &rarr; `target_type` (stores `'issue'` or `'pull_request'`).

This allows us to maintain a unified composite index across issues and PRs without having to construct artificial prefixes like `pr:NUMBER` inside `issue_id`.

#### 4.2 Target SQLite Schema (runs table)
```sql
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workflow_name TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('issue', 'pull_request')),
  target_provider TEXT NOT NULL,
  target_id TEXT NOT NULL,
  repo_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed')),
  failure_reason TEXT,
  pull_request_url TEXT,
  selected_agent TEXT,
  review_cycles_used INTEGER,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  outcome TEXT CHECK (
    outcome IN (
      'created_pr',
      'pr_waiting',
      'pr_done',
      'pr_revised',
      'pr_blocked',
      'pr_closed'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_runs_target
  ON runs (workflow_name, target_type, target_id, repo_name);
```

#### 4.3 Safe SQLite Migration Path
The database initialization in `RunStore` will dynamically detect columns and migrate legacy versions of the database in a transaction:

1. **Column Renaming:**
   * If `issue_id` exists but not `target_id`:
     `ALTER TABLE runs RENAME COLUMN issue_id TO target_id;`
   * If `issue_provider` exists but not `target_provider`:
     `ALTER TABLE runs RENAME COLUMN issue_provider TO target_provider;`
   * If `source` exists but not `target_type`:
     `ALTER TABLE runs RENAME COLUMN source TO target_type;`
   * If `target_type` does not exist:
     `ALTER TABLE runs ADD COLUMN target_type TEXT NOT NULL DEFAULT 'issue' CHECK (target_type IN ('issue', 'pull_request'));`
   * If `outcome` does not exist:
     `ALTER TABLE runs ADD COLUMN outcome TEXT CHECK (...);`

2. **Data Cleanup:**
   * Migrate any legacy `pr:NUMBER` strings inside `target_id` (from early experimental PR runs) to clean integers:
     `UPDATE runs SET target_id = substr(target_id, 4) WHERE target_type = 'pull_request' AND target_id LIKE 'pr:%';`

3. **Index Overhaul:**
   * Drop the legacy index: `DROP INDEX IF EXISTS idx_runs_issue;`
   * Recreate index: `CREATE INDEX IF NOT EXISTS idx_runs_target ON runs (workflow_name, target_type, target_id, repo_name);`

---

## Scope

### In scope:
- Schema updates in `src/config/schema.ts` to support `pull_request.watch`.
- New `listPullRequestCandidates` method in `PullRequestFollowUpClient` interface.
- GitHub and Bitbucket client implementations of `listPullRequestCandidates`.
- Refactored `autohealer watch` CLI parser to accept `--issues`, `--prs`, and `--ping` overrides.
- Refactored poll loop in `src/commands/watch.ts` executing both issue and pull request polling.
- Database-backed claiming for watch-triggered PR follow-ups.

### Out of scope:
- Fork PR follow-up support (retains current V1 limitation).
- Automatically merging PRs upon successful validation.

---

## Proposed UX

### Configuration
```yaml
workflows:
  my-workflow:
    issue:
      provider: github
      watch:
        interval_seconds: 300
    repo:
      provider: github
      name: owner/repo
    pull_request:
      watch:
        interval_seconds: 300
        ping_hours: 24
```

### CLI Command Options
```bash
# Watch both issues and pull requests (default if both configured)
autohealer watch my-workflow

# Override query, interval, and limit specifically for issues/PRs
autohealer watch my-workflow --issues
autohealer watch my-workflow --prs

# Override ping threshold for the watch loop
autohealer watch my-workflow --ping 12
```

---

## Implementation Notes

| File | Change |
|------|--------|
| `src/config/schema.ts` | 1. Add `pullRequestWatchSchema` (including `query`) and `pullRequestSchema`. <br>2. Add `pull_request` field to `workflowSchema` (optional). |
| `src/state/schema.ts` | Update `runs` table SQL definition to use `target_type`, `target_provider`, and `target_id` columns, and change index to `idx_runs_target`. |
| `src/state/run-store.ts` | 1. Implement column renaming and data cleanup migrations in `migrateDatabase`. <br>2. Update internal interfaces, query preparation SQLs, and method signatures (`claimIssueForWatch`, `claimPullRequestForFollowUp`, `findSuccessfulPullRequest`, etc.) to use `target_type`, `target_provider`, and `target_id` instead of issue-specific fields. |
| `src/repositories/types.ts` | Add `listPullRequestCandidates(input: { token: string; username?: string; repoName: string; query?: string; limit?: number }): Promise<ParsedPullRequestReference[]>` to `PullRequestFollowUpClient`. |
| `src/repositories/github/github-client.ts` | Implement `listPullRequestCandidates`. If `query` is specified, fetch via the GitHub Search API (`octokit.search.issuesAndPullRequests`) with `q: "is:pr is:open repo:owner/repo " + query`. Otherwise, list open PRs via `octokit.pulls.list`. |
| `src/repositories/bitbucket/bitbucket-client.ts` | Implement `listPullRequestCandidates`. If `query` is specified, append it to the API query parameter (`q=state="OPEN" AND (${query})`). Otherwise, fetch open PRs from the `/pullrequests?state=OPEN` endpoint. |
| `src/pr-followup/execute-pull-request-follow-up.ts` | Update `executePullRequestFollowUp` to accept an optional `runId` argument (analogous to `executeWorkflowRun`) to skip SQLite re-claiming if watch has already claimed the PR. |
| `src/commands/watch.ts` | 1. Register new options `--issues`, `--prs`, `--ping` on the `watch` Commander definition.<br>2. Load and validate `pull_request` configs.<br>3. Implement `pollWorkflowPullRequests(input)` that lists PR candidates (passing `query` and `limit`), inspects them, classifies them, claims them, and triggers `executePullRequestFollowUp`. |

---

## Tests

| File | Cases |
|------|-------|
| `tests/config/schema.test.ts` | - Validate that `pull_request` configuration block compiles.<br>- Ensure default schema values are correctly populated. |
| `tests/repositories/github-client.test.ts` | - Mock `octokit.pulls.list` and verify `listPullRequestCandidates` returns parsed references. |
| `tests/repositories/bitbucket-client.test.ts` | - Mock fetch responses for Bitbucket PR list endpoint and verify parsing. |
| `tests/commands/watch.test.ts` | - Test watch loop execution with `--prs`.<br>- Test that PRs are skipped if `claimPullRequestForFollowUp` fails. |

---

## Documentation updates on ship

1. Create `docs/specs/pull-request-watching.md` once implemented.
2. Update the README under `docs/README.md` to link to the new spec.
3. Move this task file to `docs/archive/implemented-tasks/pull-request-watch-implemented.md`.
4. Remove it from `docs/tasks/roadmap.md`.

---

## Acceptance criteria

- [ ] `autohealer watch <workflow>` successfully loops and polls both issue candidates and pull request candidates when configured.
- [ ] Watch CLI parameters allow narrowing the scope to only watch issues or only watch PRs.
- [ ] Concurrent watch operations are safely serialized/blocked via database claims.
- [ ] Stale PR runs are cleaned up/marked expired appropriately.
- [ ] Tests cover all new schema paths, PR listing clients, and watch commands.
