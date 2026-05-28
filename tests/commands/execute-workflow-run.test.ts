import { describe, expect, it } from "vitest";
import { resolveInProgressStaleMinutes } from "../../src/commands/execute-workflow-run.js";
import { RunStore } from "../../src/state/run-store.js";
import { readCliVersion } from "../../src/version.js";

describe("resolveInProgressStaleMinutes", () => {
  it("uses workflow watch config when present", () => {
    expect(
      resolveInProgressStaleMinutes({
        issue: {
          watch: {
            in_progress_stale_minutes: 90,
          },
        },
      }),
    ).toBe(90);
  });

  it("defaults to 720 minutes", () => {
    expect(resolveInProgressStaleMinutes({ issue: {} })).toBe(720);
  });
});

describe("manual run stale window", () => {
  it("respects custom in-progress stale minutes when checking blockers", () => {
    const store = RunStore.inMemory();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "123",
      repoName: "org/repo",
    });

    store.updateRunStartedAt(runId, "2099-01-01 00:00:00");

    expect(
      store.shouldSkipIssueForWatch({
        workflowName: "backend",
        issueId: "123",
        repoName: "org/repo",
        inProgressStaleMinutes: 60,
      }).skip,
    ).toBe(true);

    store.updateRunStartedAt(runId, "2000-01-01 00:00:00");

    expect(
      store.shouldSkipIssueForWatch({
        workflowName: "backend",
        issueId: "123",
        repoName: "org/repo",
        inProgressStaleMinutes: 60,
      }).skip,
    ).toBe(false);

    store.close();
  });
});

describe("readCliVersion", () => {
  it("reads package.json version", () => {
    expect(readCliVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
