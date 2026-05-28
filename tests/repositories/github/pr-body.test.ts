import { describe, expect, it } from "vitest";
import { buildPullRequestBody } from "../../../src/repositories/pr-body.js";

describe("buildPullRequestBody", () => {
  it("builds a concise Autohealer PR body", () => {
    const body = buildPullRequestBody({
      issue: {
        id: "123",
        provider: "sentry",
        title: "Backup failed",
        url: "https://sentry.example/issues/123",
        metadata: {},
      },
      candidate: {
        agentName: "builder",
        instance: 1,
        workspacePath: "/tmp/workspace",
        branchName: "autohealer/backend/123/builder-1",
        exitCode: 0,
        hasChanges: true,
        validationPassed: true,
        diff: "diff",
        completedOrder: 1,
      },
      reviewDecisions: [
        {
          status: "approved",
          summary: "Looks good.",
          requiredChanges: [],
        },
      ],
    });

    expect(body).toContain("https://sentry.example/issues/123");
    expect(body).toContain("Selected agent: builder-1");
    expect(body).toContain("Validation: passed");
    expect(body).toContain("approved: Looks good.");
  });

  it("adds Closes footer for GitHub issue workflows", () => {
    const body = buildPullRequestBody({
      issue: {
        id: "42",
        provider: "github",
        title: "Login broken",
        url: "https://github.com/org/repo/issues/42",
        metadata: {},
      },
      candidate: {
        agentName: "builder",
        instance: 1,
        workspacePath: "/tmp/workspace",
        branchName: "autohealer/org/42/builder-1",
        exitCode: 0,
        hasChanges: true,
        validationPassed: true,
        diff: "diff",
        completedOrder: 1,
      },
      reviewDecisions: [],
    });

    expect(body).toContain("Closes #42");
  });
});
