import { tmpdir } from "node:os";
import { describe, expect, it, afterEach } from "vitest";
import { RunStore } from "../../src/state/run-store.js";

describe("RunStore", () => {
  const stores: RunStore[] = [];

  afterEach(() => {
    for (const store of stores) {
      store.close();
    }
  });

  function createStore(): RunStore {
    const store = RunStore.inMemory();
    stores.push(store);
    return store;
  }

  it("records started, succeeded, and failed runs", () => {
    const store = createStore();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });

    store.completeSuccess(runId, {
      pullRequestUrl: "https://github.example/pull/1",
      selectedAgent: "builder-1",
      reviewCyclesUsed: 2,
    });

    const record = store.getRun(runId);
    expect(record).toMatchObject({
      status: "succeeded",
      pullRequestUrl: "https://github.example/pull/1",
      selectedAgent: "builder-1",
      reviewCyclesUsed: 2,
      failureReason: null,
    });
    expect(record?.completedAt).toBeTruthy();

    const failedRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "999",
      repoName: "org/repo",
    });
    store.completeFailed(failedRunId, "Review rejected the patch.");

    expect(store.getRun(failedRunId)).toMatchObject({
      status: "failed",
      failureReason: "Review rejected the patch.",
      pullRequestUrl: null,
    });
  });

  it("finds an existing successful pull request for the same issue", () => {
    const store = createStore();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });

    store.completeSuccess(runId, {
      pullRequestUrl: "https://github.example/pull/42",
    });

    expect(
      store.findSuccessfulPullRequest({
        workflowName: "backend",
        issueId: "120189445",
        repoName: "org/repo",
      }),
    ).toEqual({
      runId,
      pullRequestUrl: "https://github.example/pull/42",
      completedAt: expect.any(String),
    });

    expect(
      store.findSuccessfulPullRequest({
        workflowName: "backend",
        issueId: "other-issue",
        repoName: "org/repo",
      }),
    ).toBeNull();
  });

  it("skips watch issues with an existing successful pull request", () => {
    const store = createStore();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });
    store.completeSuccess(runId, {
      pullRequestUrl: "https://github.example/pull/42",
    });

    expect(
      store.shouldSkipIssueForWatch({
        workflowName: "backend",
        issueId: "120189445",
        repoName: "org/repo",
      }),
    ).toEqual({
      skip: true,
      reason: "existing_pull_request",
      detail: "https://github.example/pull/42",
    });
  });

  it("skips watch issues while a recent run is still in progress", () => {
    const store = createStore();
    store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });

    const skip = store.shouldSkipIssueForWatch({
      workflowName: "backend",
      issueId: "120189445",
      repoName: "org/repo",
      inProgressStaleMinutes: 720,
    });

    expect(skip.skip).toBe(true);
    if (skip.skip) {
      expect(skip.reason).toBe("run_in_progress");
      expect(skip.detail).toContain("run ");
    }
  });

  it("atomically claims an issue for watch and blocks duplicate claims", () => {
    const store = createStore();
    const input = {
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
      inProgressStaleMinutes: 720,
    };

    const firstClaim = store.claimIssueForWatch(input);
    const secondClaim = store.claimIssueForWatch(input);

    expect(firstClaim).toEqual({
      claimed: true,
      runId: expect.any(Number),
    });
    expect(secondClaim).toEqual({
      claimed: false,
      reason: "run_in_progress",
      detail: expect.stringContaining("run "),
    });
  });

  it("deduplicates concurrent watch claims against the same database", async () => {
    const databasePath = `${tmpdir()}/autohealer-claim-${Date.now()}.db`;
    const storeA = RunStore.open(databasePath);
    const storeB = RunStore.open(databasePath);
    stores.push(storeA, storeB);

    const input = {
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
      inProgressStaleMinutes: 720,
    };

    const [firstClaim, secondClaim] = await Promise.all([
      Promise.resolve(storeA.claimIssueForWatch(input)),
      Promise.resolve(storeB.claimIssueForWatch(input)),
    ]);

    const claims = [firstClaim, secondClaim];
    const claimed = claims.filter((claim) => claim.claimed);
    const blocked = claims.filter((claim) => !claim.claimed);

    expect(claimed).toHaveLength(1);
    expect(blocked).toHaveLength(1);
    if (!blocked[0]?.claimed) {
      expect(blocked[0].reason).toBe("run_in_progress");
    }
  });

  it("expires stale started runs so watch can claim the issue again", () => {
    const store = createStore();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });

    store.updateRunStartedAt(runId, "2000-01-01 00:00:00");

    const claim = store.claimIssueForWatch({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
      inProgressStaleMinutes: 60,
    });

    expect(claim).toMatchObject({
      claimed: true,
      runId: expect.any(Number),
    });
    expect(store.getRun(runId)).toMatchObject({
      status: "failed",
      failureReason: expect.stringContaining("stale window"),
    });
  });

  it("lists runs newest first with workflow, status, and limit filters", () => {
    const store = createStore();

    const olderId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "100",
      repoName: "org/repo",
    });
    store.updateRunStartedAt(olderId, "2000-01-01 00:00:00");
    store.completeSuccess(olderId, { pullRequestUrl: "https://github.example/pull/1" });

    const newerId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "200",
      repoName: "org/repo",
    });
    store.updateRunStartedAt(newerId, "2099-01-01 00:00:00");
    store.completeFailed(newerId, "Validation failed.");

    store.startRun({
      workflowName: "frontend",
      issueProvider: "sentry",
      issueId: "300",
      repoName: "org/web",
    });

    expect(store.listRuns({ limit: 1 }).map((run) => run.id)).toEqual([newerId]);
    expect(store.listRuns({ workflowName: "backend" }).map((run) => run.id)).toEqual([newerId, olderId]);
    expect(store.listRuns({ status: "failed" }).map((run) => run.id)).toEqual([newerId]);
    expect(store.listRuns()).toHaveLength(3);
  });

  it("allows watch retries after a failed run for the same issue", () => {
    const store = createStore();
    const failedRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "120189445",
      repoName: "org/repo",
    });
    store.completeFailed(failedRunId, "Validation failed.");

    expect(
      store.findSuccessfulPullRequest({
        workflowName: "backend",
        issueId: "120189445",
        repoName: "org/repo",
      }),
    ).toBeNull();
  });
});
