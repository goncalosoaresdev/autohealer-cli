# Task: Pull request babysitting

**Status:** Planned  
**Depends on:** [../specs/run-pipeline.md](../specs/run-pipeline.md), [../specs/repo-providers.md](../specs/repo-providers.md), [../specs/agents-and-review.md](../specs/agents-and-review.md)

Add a manual PR follow-up path that lets Autohealer revise an existing pull request from a PR reference, similar to how `run --issue` starts from an issue reference. The longer-term goal is PR babysitting, but v1 should start with the smallest useful command surface.

## Goal

Given an existing Autohealer-created pull request, `run --pr` should be able to:

- Detect new review comments, requested changes, and unresolved feedback.
- Detect failed CI/CD checks and collect useful logs or summaries.
- Ask builder agents to revise the existing branch when feedback is actionable.
- Push follow-up commits to the same branch and notify the user.
- Stop cleanly when no action is needed, the PR is closed, or the work needs human input.

## Product stance

- Autohealer still creates **draft PRs only**.
- Autohealer does **not** auto-merge.
- Autohealer does **not** mark feedback resolved on behalf of humans in v1.
- Autohealer only modifies branches it created (`autohealer/*`) unless explicitly forced.
- Human review remains authoritative. A human can close the PR, remove labels, or comment with a stop command.

## Recommended approach

Start with `run --pr`, not a new watch loop. This gives operators an explicit manual command for "look at this PR and try to address feedback" without committing to daemon semantics.

Recommended v1:

1. `autohealer run <workflow> --pr <url-or-number>` inspects and revises one PR.
2. `--issue` and `--pr` are mutually exclusive.
3. The PR path reuses workflow repo credentials, builder agents, validation, reviewer agents, notifications, and work-dir layout.
4. `watch` behavior remains an open design question.

This keeps existing issue watch semantics intact and avoids treating PR comments as issue-provider comments.

## Proposed UX

Initial CLI shape:

```bash
autohealer run backend --pr 42
autohealer run backend --pr https://github.com/org/repo/pull/42
autohealer run backend --pr https://bitbucket.org/workspace/repo/pull-requests/42
```

Existing issue flow remains:

```bash
autohealer run backend --issue 123
```

Possible later commands or flags:

```bash
autohealer watch backend --pr
autohealer pr watch backend
autohealer pr run backend --pr <url-or-number>
```

Recommendation for v1: only add `--pr` to `run`. Defer watch syntax until manual PR follow-up behavior is proven.

## Configuration

No config is required for v1. Use existing workflow agents, validation, repo credentials, notifications, and timeouts.

Optional later config:

```yaml
workflows:
  backend:
    pr_follow_up:
      max_revision_cycles: 3
      ci_logs: true
      review_comments: true
      draft_only: true
```

Suggested defaults:

| Field | Default | Notes |
|-------|---------|-------|
| `max_revision_cycles` | `3` | Separate from pre-PR review cycles |
| `ci_logs` | `true` | Fetch failed check details when provider supports it |
| `review_comments` | `true` | Include review comments and requested changes |
| `draft_only` | `true` | v1 only touches draft Autohealer PRs |

## State model

V1 can avoid new persistent state if `run --pr` is a one-shot command. It can create a normal `runs` row with the same `pull_request_url` and a PR-derived issue id, or add a nullable `source` field later if needed.

Recommended v1 state:

- Reuse `runs` to record start/success/failure.
- Store `pull_request_url` on success.
- Use `issue_provider = "pull_request"` or add a distinct source field only if the schema needs to distinguish issue runs from PR runs.

Open design point: decide whether PR follow-up should create normal run history rows before implementation.

Later watch/babysitting state:

Proposed table:

```sql
CREATE TABLE IF NOT EXISTS pull_request_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL,
  repo_provider TEXT NOT NULL,
  repo_name TEXT NOT NULL,
  pull_request_number INTEGER NOT NULL,
  pull_request_url TEXT NOT NULL,
  head_branch TEXT NOT NULL,
  last_seen_feedback_at TEXT,
  last_seen_checks_sha TEXT,
  revision_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('active', 'waiting', 'blocked', 'closed', 'done')),
  blocked_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Rules:

- Create row after `createDraftPullRequest()` succeeds.
- `status = active` while the PR is open and eligible.
- `status = waiting` when checks are pending or no actionable feedback exists.
- `status = blocked` when action is unsafe or ambiguous.
- `status = done` when checks pass and there is no requested-change feedback.
- `status = closed` when provider says PR is closed or merged.

## Repository provider API

Extend `PullRequestClient` or add a separate `PullRequestFollowUpClient`.

Recommended new interface:

```typescript
export type PullRequestSignal =
  | {
      kind: "review_feedback";
      source: "review" | "comment" | "thread";
      author: string;
      body: string;
      createdAt: string;
      url?: string;
      filePath?: string;
      line?: number;
    }
  | {
      kind: "ci_failure";
      provider: "github_checks" | "github_status" | "bitbucket_pipeline";
      name: string;
      conclusion: string;
      summary?: string;
      url?: string;
    };

export type PullRequestInspection = {
  number: number;
  url: string;
  state: "open" | "closed" | "merged";
  draft: boolean;
  headBranch: string;
  headSha: string;
  actionable: PullRequestSignal[];
  pending: PullRequestSignal[];
  blockedReason?: string;
};

export interface PullRequestFollowUpClient {
  parsePullRequestReference(input: { repoName: string; reference: string }): { number: number; url?: string };
  inspectPullRequest(input: { repoName: string; token: string; number: number }): Promise<PullRequestInspection>;
}
```

Provider notes:

- GitHub can support URL/number parsing, draft state, review comments, reviews, check runs, statuses, and workflow run URLs.
- Bitbucket can support PR comments and pipeline status, but label-based discovery is not available today.
- Keep provider-specific payloads out of agent prompts; normalize into `PullRequestSignal`.

## Agent flow

Use existing builder agents, not reviewer agents, for follow-up revisions.

1. Parse `--pr` into a provider PR number.
2. Inspect PR and normalize actionable signals.
3. If no actionable signals:
   - pending checks → mark `waiting`
   - clean checks + no feedback → mark `done` or notify ready for human review
4. If actionable signals exist:
   - recreate or reuse the Autohealer worktree for the PR head branch
   - fetch the latest head branch
   - write a PR follow-up contract under `.autohealer/pr-followup/`
   - run one builder revision with feedback context
   - run validation
   - optionally run reviewer agents on the new diff
   - commit and push to the same PR branch
   - update follow-up state and notify

Follow-up instructions should include:

- PR title, URL, branch, and latest head SHA
- normalized review comments
- failed check names and summaries
- links to external logs, not huge raw logs by default
- explicit rule: modify only the existing Autohealer PR branch

## CI/CD handling

V1 should distinguish between:

| Check state | Behavior |
|-------------|----------|
| Pending / queued | Wait |
| Failed with logs or summary | Actionable if logs mention files, tests, stack traces, or errors |
| Failed without useful detail | Blocked; notify human |
| Cancelled / skipped | Wait or ignore, provider-specific |
| Passed | No CI action |

Do not stream full CI logs into prompts by default. Start with:

- check name
- conclusion
- URL
- first useful failure summary if API provides it

Add raw log fetching only behind `pr_follow_up.ci_logs: true`, with truncation and secret redaction.

## Feedback comment handling

Actionable in v1:

- PR review state `CHANGES_REQUESTED`
- unresolved review comments on changed files
- comments by non-Autohealer users that mention fix/change/fail/broken/regression
- explicit trigger command, if added later: `/autohealer fix`

Not actionable in v1:

- comments authored by Autohealer
- approval-only reviews
- general praise or discussion without requested change
- stale comments already seen in `last_seen_feedback_at`
- comments after a stop label/comment

## Watch integration

Undecided. Do not implement watch behavior in v1 unless product direction is clarified.

Potential shapes:

- `autohealer watch backend --pr` to poll Autohealer PRs instead of issues.
- `autohealer watch backend --include-prs` to poll both issues and PRs.
- `autohealer pr watch backend` as a separate command namespace.

Design questions:

- Should watch discover PRs from labels, stored run history, branch prefix, or all open Autohealer PRs?
- Should watch require `issue.watch`, or should PR watch only need repo credentials?
- Should one process poll both issue candidates and PR feedback, or should they be separate loops?
- How should concurrent follow-up attempts be claimed?

## Run integration

`run --pr`:

- Load workflow and repo credentials.
- Parse PR reference through the repo provider.
- Inspect PR.
- Verify the PR belongs to the configured repo.
- Verify the PR head branch matches Autohealer ownership rules (`autohealer/*`) unless `--force`.
- If checks are pending, exit 0 after reporting that follow-up is waiting.
- If actionable feedback is already present, perform one revision cycle.
- If no actionable feedback exists, exit 0 with a clear "nothing to do" message.

Default `run --issue` behavior remains unchanged.

## Non-goals for v1

- Auto-merge
- Resolving review threads automatically
- Rebasing arbitrary human branches
- Editing PRs not created by Autohealer, unless an explicit later `--force` behavior is accepted
- Unlimited revision loops
- Full CI log ingestion without truncation
- Provider-specific agent prompts

## Implementation plan

### 1. Config schema

Files:

- `src/config/schema.ts`
- `docs/specs/config-schema.md` when shipped
- `autohealer.example.yml`
- `README.md`

No config required for v1. If optional config is added later, add `pr_follow_up` workflow schema with defaults and validation.

### 2. State

Files:

- `src/state/schema.ts`
- `src/state/run-store.ts` or new `src/state/pr-followup-store.ts`
- `tests/state/*`

For v1, decide whether normal `runs` rows are enough. Add a dedicated table only if watch mode or duplicate PR follow-up claims are included.

### 3. Repository provider extensions

Files:

- `src/repositories/types.ts`
- `src/repositories/github/*`
- `src/repositories/bitbucket/*`
- `tests/repositories/*`

Add PR reference parsing and inspection APIs. Start with GitHub first because it has richer review/check APIs. Make Bitbucket return a clear unsupported or limited implementation if needed.

### 4. PR follow-up engine

New files:

- `src/pr-followup/pr-followup-service.ts`
- `src/pr-followup/pr-signal.ts`
- `src/pr-followup/pr-followup-contract.ts`

Responsibilities:

- parse PR reference
- inspect PR
- decide `wait`, `revise`, `blocked`, `done`
- build follow-up instructions
- run builder revision
- validate/review
- commit and push
- update state

### 5. Command integration

Files:

- `src/commands/run.ts`
- `src/commands/execute-workflow-run.ts`

Add flags:

| Flag | Command | Purpose |
|------|---------|---------|
| `--pr <url-or-number>` | `run` | Start from an existing pull request |

Validation:

- `--issue` and `--pr` are mutually exclusive.
- `--dry-run` support is optional; if unsupported in v1, fail with a clear message.
- `--skip-review` can keep its current meaning for the post-fix review phase.
- `--force` can allow non-Autohealer branches only if explicitly accepted.

Watch integration is intentionally left out of the v1 implementation plan.

### 6. Notifications

Files:

- `src/notifications/messages.ts`
- `src/notifications/workflow-notifier.ts`
- issue follow-up hooks if needed

Notify on:

- follow-up revision pushed
- CI feedback blocked or ambiguous
- PR appears ready for human review
- PR closed/merged, if observed

### 7. Tests

Minimum tests:

| Area | Cases |
|------|-------|
| Run command | rejects missing source, rejects both `--issue` and `--pr`, accepts PR URL/number |
| GitHub repo client | parse PR references, inspect review comments, inspect failed checks |
| Decision engine | wait vs revise vs blocked vs done |
| Command integration | `run --pr` waiting/no-op/revise paths |
| Agent contract | feedback and CI signals rendered with truncation/redaction |

## Open questions

1. Should follow-up revisions use only builder agents, or also rerun reviewer agents before pushing?
2. Should passing CI mark a draft PR ready for review, or only notify that it is ready?
3. Should Bitbucket support ship in v1, or should GitHub ship first with a limited provider capability flag?
4. What should `watch` do later: poll PRs only, issues + PRs, or use a separate `pr watch` namespace?
5. Should `--force` allow PR branches not created by Autohealer?

## Acceptance criteria

- [ ] `run --pr <url-or-number>` starts from an existing PR.
- [ ] `run` rejects using `--issue` and `--pr` together.
- [ ] Failed GitHub checks produce normalized actionable signals.
- [ ] Requested changes and review comments produce normalized actionable signals.
- [ ] Builder agents can revise and push the existing Autohealer PR branch.
- [ ] Notifications explain waiting, no-op, revised, blocked, and ready states.
- [ ] Specs are updated when behavior ships.
