import { describe, expect, it } from "vitest";
import { MissingRunLabelError } from "../../../src/providers/errors.js";
import { jiraIssueProviderDefinition } from "../../../src/providers/jira/definition.js";

describe("jiraIssueProviderDefinition", () => {
  it("requires the configured run label unless forced", () => {
    expect(() =>
      jiraIssueProviderDefinition.validateFetchedIssue?.({
        issue: {
          id: "BACKEND-1",
          provider: "jira",
          title: "Bug",
          metadata: { runLabelApplied: false },
        },
        issueConfig: {
          provider: "jira",
          site: "mycompany",
          project: "BACKEND",
          run_label: "autohealer",
          issue_comments: true,
        },
      }),
    ).toThrow(MissingRunLabelError);
  });

  it("collects email and token secrets", () => {
    expect(
      jiraIssueProviderDefinition.collectRunSecrets?.(
        {
          provider: "jira",
          site: "mycompany",
          project: "BACKEND",
          run_label: "autohealer",
          issue_comments: true,
        },
        {
          max_review_cycles: 3,
          agent_timeout_seconds: 1800,
          validation_timeout_seconds: 600,
          jira_email: "user@example.com",
          jira_token: "secret-token",
        },
      ),
    ).toEqual(["secret-token", "user@example.com"]);
  });
});
