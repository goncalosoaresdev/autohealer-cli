import { describe, expect, it } from "vitest";
import { pullRequestCreatedMessage, runFailedMessage, runStartedMessage } from "../../src/notifications/messages.js";

const issue = {
  id: "123",
  provider: "sentry" as const,
  title: "Backup failed",
  url: "https://sentry.example/issues/123",
  metadata: {},
};

describe("notification messages", () => {
  it("builds a run started message", () => {
    expect(
      runStartedMessage({
        workflowName: "backend",
        repoName: "my-org/backend",
        issue,
      }),
    ).toEqual({
      title: "Autohealer run started",
      description: "Backup failed",
      fields: [
        { name: "Workflow", value: "backend" },
        { name: "Repository", value: "my-org/backend" },
        { name: "Issue", value: "https://sentry.example/issues/123" },
      ],
    });
  });

  it("builds a PR created message", () => {
    const message = pullRequestCreatedMessage({
      workflowName: "backend",
      repoName: "my-org/backend",
      issue,
      pullRequestUrl: "https://github.example/pull/1",
    });

    expect(message.title).toBe("Autohealer created a draft PR");
    expect(message.fields).toContainEqual({
      name: "Pull request",
      value: "https://github.example/pull/1",
    });
  });

  it("builds a failure message with structured details", () => {
    const message = runFailedMessage({
      workflowName: "backend",
      repoName: "my-org/backend",
      issue,
      reason: "Review did not approve the patch after 3/3 cycle(s).",
      details: [
        {
          name: "Reviewer 1 (needs_changes)",
          value: "Make the dump option opt-in.",
        },
      ],
    });

    expect(message.title).toBe("Autohealer run failed");
    expect(message.description).toContain("Review did not approve");
    expect(message.description).toContain("**Reviewer 1 (needs_changes)**");
    expect(message.description).toContain("Make the dump option opt-in.");
  });
});
