import { describe, expect, it } from "vitest";
import { MissingRunLabelError } from "../../../src/providers/errors.js";
import { githubIssuesProviderDefinition } from "../../../src/providers/github-issues/definition.js";

describe("githubIssuesProviderDefinition", () => {
  it("requires the configured run label unless forced", () => {
    expect(() =>
      githubIssuesProviderDefinition.validateFetchedIssue?.({
        issue: {
          id: "42",
          provider: "github",
          title: "Bug",
          metadata: { runLabelApplied: false },
        },
        issueConfig: {
          provider: "github",
          name: "my-org/backend-api",
          run_label: "autohealer",
          issue_comments: true,
        },
      }),
    ).toThrow(MissingRunLabelError);
  });

  it("scopes watch queries with repo and label boundaries", () => {
    expect(
      githubIssuesProviderDefinition.resolveWatchOptions(
        {
          provider: "github",
          name: "my-org/backend-api",
          run_label: "autohealer",
          issue_comments: true,
        },
        { query: "assignee:@me" },
      ).query,
    ).toBe("repo:my-org/backend-api is:issue is:open label:autohealer assignee:@me");
  });
});
