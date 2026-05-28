import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { RUNS_INDEX_SQL, RUNS_TABLE_SQL } from "./schema.js";

export type RunStatus = "started" | "succeeded" | "failed";

export type StartRunInput = {
  workflowName: string;
  issueProvider: string;
  issueId: string;
  repoName: string;
};

export type CompleteRunSuccessInput = {
  pullRequestUrl: string;
  selectedAgent?: string;
  reviewCyclesUsed?: number;
};

export type ExistingPullRequest = {
  runId: number;
  pullRequestUrl: string;
  completedAt: string | null;
};

export type WatchSkipReason = "existing_pull_request" | "run_in_progress";

export type WatchSkipResult =
  | { skip: false }
  | { skip: true; reason: WatchSkipReason; detail: string };

export type ClaimIssueForWatchInput = StartRunInput & {
  inProgressStaleMinutes?: number;
};

export type ClaimIssueForWatchResult =
  | { claimed: true; runId: number }
  | { claimed: false; reason: WatchSkipReason; detail: string };

export type RunRecord = {
  id: number;
  workflowName: string;
  issueProvider: string;
  issueId: string;
  repoName: string;
  status: RunStatus;
  failureReason: string | null;
  pullRequestUrl: string | null;
  selectedAgent: string | null;
  reviewCyclesUsed: number | null;
  startedAt: string;
  completedAt: string | null;
};

export type ListRunsFilter = {
  workflowName?: string;
  status?: RunStatus;
  limit?: number;
};

const DEFAULT_LIST_RUNS_LIMIT = 20;
const MAX_LIST_RUNS_LIMIT = 500;

type RunRow = {
  id: number;
  workflow_name: string;
  issue_provider: string;
  issue_id: string;
  repo_name: string;
  status: RunStatus;
  failure_reason: string | null;
  pull_request_url: string | null;
  selected_agent: string | null;
  review_cycles_used: number | null;
  started_at: string;
  completed_at: string | null;
};

export function resolveStateDatabasePath(workDir: string): string {
  return `${workDir.replace(/\/$/, "")}/state.db`;
}

export function initializeDatabase(db: Database.Database): void {
  db.exec(RUNS_TABLE_SQL);
  db.exec(RUNS_INDEX_SQL);
}

export class RunStore {
  private readonly db: Database.Database;

  constructor(database: Database.Database) {
    this.db = database;
    this.db.pragma("journal_mode = WAL");
    initializeDatabase(this.db);
  }

  static open(databasePath: string): RunStore {
    mkdirSync(dirname(databasePath), { recursive: true });
    return new RunStore(new Database(databasePath));
  }

  static inMemory(): RunStore {
    return new RunStore(new Database(":memory:"));
  }

  close(): void {
    this.db.close();
  }

  startRun(input: StartRunInput): number {
    const result = this.db
      .prepare(
        `INSERT INTO runs (
          workflow_name,
          issue_provider,
          issue_id,
          repo_name,
          status
        ) VALUES (?, ?, ?, ?, 'started')`,
      )
      .run(input.workflowName, input.issueProvider, input.issueId, input.repoName);

    return Number(result.lastInsertRowid);
  }

  completeSuccess(runId: number, input: CompleteRunSuccessInput): void {
    this.db
      .prepare(
        `UPDATE runs
         SET status = 'succeeded',
             failure_reason = NULL,
             pull_request_url = ?,
             selected_agent = ?,
             review_cycles_used = ?,
             completed_at = datetime('now')
         WHERE id = ?`,
      )
      .run(
        input.pullRequestUrl,
        input.selectedAgent ?? null,
        input.reviewCyclesUsed ?? null,
        runId,
      );
  }

  completeFailed(runId: number, failureReason: string): void {
    this.db
      .prepare(
        `UPDATE runs
         SET status = 'failed',
             failure_reason = ?,
             completed_at = datetime('now')
         WHERE id = ?`,
      )
      .run(failureReason, runId);
  }

  findSuccessfulPullRequest(input: {
    workflowName: string;
    issueId: string;
    repoName: string;
  }): ExistingPullRequest | null {
    const row = this.db
      .prepare(
        `SELECT id, pull_request_url, completed_at
         FROM runs
         WHERE workflow_name = ?
           AND issue_id = ?
           AND repo_name = ?
           AND status = 'succeeded'
           AND pull_request_url IS NOT NULL
         ORDER BY completed_at DESC, id DESC
         LIMIT 1`,
      )
      .get(input.workflowName, input.issueId, input.repoName) as
      | {
          id: number;
          pull_request_url: string;
          completed_at: string | null;
        }
      | undefined;

    if (!row) {
      return null;
    }

    return {
      runId: row.id,
      pullRequestUrl: row.pull_request_url,
      completedAt: row.completed_at,
    };
  }

  /** @internal Used by tests to simulate stale in-progress runs. */
  updateRunStartedAt(runId: number, startedAt: string): void {
    this.db.prepare("UPDATE runs SET started_at = ? WHERE id = ?").run(startedAt, runId);
  }

  getRun(runId: number): RunRecord | null {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(runId) as RunRow | undefined;

    if (!row) {
      return null;
    }

    return mapRunRow(row);
  }

  listRuns(filter: ListRunsFilter = {}): RunRecord[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.workflowName !== undefined) {
      conditions.push("workflow_name = ?");
      params.push(filter.workflowName);
    }

    if (filter.status !== undefined) {
      conditions.push("status = ?");
      params.push(filter.status);
    }

    const limit = clampListRunsLimit(filter.limit);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM runs
         ${whereClause}
         ORDER BY started_at DESC, id DESC
         LIMIT ?`,
      )
      .all(...params, limit) as RunRow[];

    return rows.map(mapRunRow);
  }

  shouldSkipIssueForWatch(input: {
    workflowName: string;
    issueId: string;
    repoName: string;
    inProgressStaleMinutes?: number;
  }): WatchSkipResult {
    const blocker = this.findWatchBlocker(input);

    if (blocker) {
      return blocker;
    }

    return { skip: false };
  }

  claimIssueForWatch(input: ClaimIssueForWatchInput): ClaimIssueForWatchResult {
    const claim = this.db.transaction((claimInput: ClaimIssueForWatchInput) => {
      this.expireStaleStartedRuns(claimInput);

      const blocker = this.findWatchBlocker(claimInput);

      if (blocker) {
        return {
          claimed: false as const,
          reason: blocker.reason,
          detail: blocker.detail,
        };
      }

      const runId = this.startRun(claimInput);

      return {
        claimed: true as const,
        runId,
      };
    });

    return claim(input);
  }

  expireStaleStartedRunsForIssue(input: {
    workflowName: string;
    issueId: string;
    repoName: string;
    inProgressStaleMinutes?: number;
  }): void {
    this.expireStaleStartedRuns(input);
  }

  private expireStaleStartedRuns(input: {
    workflowName: string;
    issueId: string;
    repoName: string;
    inProgressStaleMinutes?: number;
  }): void {
    const staleMinutes = input.inProgressStaleMinutes ?? 720;

    this.db
      .prepare(
        `UPDATE runs
         SET status = 'failed',
             failure_reason = 'Previous run expired after exceeding the in-progress stale window.',
             completed_at = datetime('now')
         WHERE workflow_name = ?
           AND issue_id = ?
           AND repo_name = ?
           AND status = 'started'
           AND started_at <= datetime('now', ?)`,
      )
      .run(input.workflowName, input.issueId, input.repoName, `-${staleMinutes} minutes`);
  }

  private findWatchBlocker(input: {
    workflowName: string;
    issueId: string;
    repoName: string;
    inProgressStaleMinutes?: number;
  }): Extract<WatchSkipResult, { skip: true }> | null {
    const existingPullRequest = this.findSuccessfulPullRequest({
      workflowName: input.workflowName,
      issueId: input.issueId,
      repoName: input.repoName,
    });

    if (existingPullRequest) {
      return {
        skip: true,
        reason: "existing_pull_request",
        detail: existingPullRequest.pullRequestUrl,
      };
    }

    const staleMinutes = input.inProgressStaleMinutes ?? 720;
    const inProgress = this.db
      .prepare(
        `SELECT id, started_at
         FROM runs
         WHERE workflow_name = ?
           AND issue_id = ?
           AND repo_name = ?
           AND status = 'started'
           AND started_at > datetime('now', ?)
         ORDER BY started_at DESC, id DESC
         LIMIT 1`,
      )
      .get(input.workflowName, input.issueId, input.repoName, `-${staleMinutes} minutes`) as
      | { id: number; started_at: string }
      | undefined;

    if (inProgress) {
      return {
        skip: true,
        reason: "run_in_progress",
        detail: `run ${inProgress.id} started at ${inProgress.started_at}`,
      };
    }

    return null;
  }
}

function clampListRunsLimit(limit: number | undefined): number {
  const value = limit ?? DEFAULT_LIST_RUNS_LIMIT;

  if (!Number.isFinite(value) || value < 1) {
    return DEFAULT_LIST_RUNS_LIMIT;
  }

  return Math.min(Math.floor(value), MAX_LIST_RUNS_LIMIT);
}

function mapRunRow(row: RunRow): RunRecord {
  return {
    id: row.id,
    workflowName: row.workflow_name,
    issueProvider: row.issue_provider,
    issueId: row.issue_id,
    repoName: row.repo_name,
    status: row.status,
    failureReason: row.failure_reason,
    pullRequestUrl: row.pull_request_url,
    selectedAgent: row.selected_agent,
    reviewCyclesUsed: row.review_cycles_used,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}
