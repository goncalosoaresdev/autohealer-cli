import { describe, expect, it, vi } from "vitest";
import { executeReviewCycles, resolveBuilderAttempt, resolveConfigAgentName } from "../../src/review/review-cycle.js";
import type { PatchCandidate } from "../../src/review/patch-selection.js";
import type { ReviewDecision } from "../../src/review/review-decision.js";

const baseCandidate: PatchCandidate = {
  agentName: "builder",
  instance: 1,
  workspacePath: "/tmp/workspace",
  branchName: "autohealer/backend-1",
  exitCode: 0,
  hasChanges: true,
  diff: "diff --git a/config.php",
  completedOrder: 1,
};

const builderAgent = {
  type: "codex" as const,
  goal: "fix_issue",
  instances: 1,
};

const issue = {
  id: "1",
  provider: "sentry" as const,
  title: "Error",
  metadata: {},
};

const issueContext = {
  issueMarkdown: "",
  targetHints: [],
  compactSummary: "Error",
};

function needsChangesDecision(): ReviewDecision {
  return {
    status: "needs_changes",
    summary: "Adjust defaults.",
    requiredChanges: ["Make the dump option opt-in."],
  };
}

function approvedDecision(): ReviewDecision {
  return {
    status: "approved",
    summary: "Looks good.",
    requiredChanges: [],
  };
}

describe("resolveConfigAgentName", () => {
  it("strips fallback suffix from agent labels", () => {
    expect(resolveConfigAgentName("builder:claude")).toBe("builder");
    expect(resolveConfigAgentName("builder")).toBe("builder");
  });
});

describe("resolveBuilderAttempt", () => {
  it("selects the fallback attempt label when present", () => {
    const attempt = resolveBuilderAttempt("builder:claude", {
      ...builderAgent,
      fallback: "claude",
    });

    expect(attempt.label).toBe("builder:claude");
    expect(attempt.agent.type).toBe("claude");
  });
});

describe("executeReviewCycles", () => {
  it("approves on the first review without running a builder revision", async () => {
    const runBuilderRevision = vi.fn();
    const runReview = vi.fn().mockResolvedValueOnce({
      decisions: [approvedDecision()],
      passed: true,
    });

    const result = await executeReviewCycles({
      candidate: baseCandidate,
      builderAgentName: "builder",
      builderAgent,
      maxReviewCycles: 3,
      workflowName: "backend",
      issue,
      issueContext,
      reviewerTasks: [],
      agentRunner: {} as never,
      secrets: [],
      agentTimeoutSeconds: 60,
      runBuilderRevision,
      runReview,
    });

    expect(result.passed).toBe(true);
    expect(result.reviewCyclesUsed).toBe(1);
    expect(runBuilderRevision).not.toHaveBeenCalled();
    expect(runReview).toHaveBeenCalledTimes(1);
  });

  it("runs a builder revision and reviews again when needs_changes", async () => {
    const runBuilderRevision = vi.fn(async ({ candidate }) => ({
      ...candidate,
      diff: "diff --git a/config.php b/config.php",
    }));
    const runReview = vi
      .fn()
      .mockResolvedValueOnce({
        decisions: [needsChangesDecision()],
        passed: false,
      })
      .mockResolvedValueOnce({
        decisions: [approvedDecision()],
        passed: true,
      });

    const result = await executeReviewCycles({
      candidate: baseCandidate,
      builderAgentName: "builder",
      builderAgent,
      maxReviewCycles: 3,
      workflowName: "backend",
      issue,
      issueContext,
      reviewerTasks: [],
      agentRunner: {} as never,
      secrets: [],
      agentTimeoutSeconds: 60,
      runBuilderRevision,
      runReview,
    });

    expect(result.passed).toBe(true);
    expect(result.reviewCyclesUsed).toBe(2);
    expect(runBuilderRevision).toHaveBeenCalledTimes(1);
    expect(runReview).toHaveBeenCalledTimes(2);
  });

  it("stops after max_review_cycles when still needs_changes", async () => {
    const runBuilderRevision = vi.fn(async ({ candidate }) => ({
      ...candidate,
      diff: "diff --git a/config.php b/config.php",
    }));
    const runReview = vi.fn().mockResolvedValue({
      decisions: [needsChangesDecision()],
      passed: false,
    });

    const result = await executeReviewCycles({
      candidate: baseCandidate,
      builderAgentName: "builder",
      builderAgent,
      maxReviewCycles: 2,
      workflowName: "backend",
      issue,
      issueContext,
      reviewerTasks: [],
      agentRunner: {} as never,
      secrets: [],
      agentTimeoutSeconds: 60,
      runBuilderRevision,
      runReview,
    });

    expect(result.passed).toBe(false);
    expect(result.reviewCyclesUsed).toBe(2);
    expect(runBuilderRevision).toHaveBeenCalledTimes(1);
    expect(runReview).toHaveBeenCalledTimes(2);
  });

  it("does not retry builder revisions after a hard rejection", async () => {
    const runBuilderRevision = vi.fn();
    const runReview = vi.fn().mockResolvedValueOnce({
      decisions: [
        {
          status: "rejected",
          summary: "Unsafe change.",
          requiredChanges: [],
        },
      ],
      passed: false,
    });

    const result = await executeReviewCycles({
      candidate: baseCandidate,
      builderAgentName: "builder",
      builderAgent,
      maxReviewCycles: 3,
      workflowName: "backend",
      issue,
      issueContext,
      reviewerTasks: [],
      agentRunner: {} as never,
      secrets: [],
      agentTimeoutSeconds: 60,
      runBuilderRevision,
      runReview,
    });

    expect(result.passed).toBe(false);
    expect(result.reviewCyclesUsed).toBe(1);
    expect(runBuilderRevision).not.toHaveBeenCalled();
  });
});
