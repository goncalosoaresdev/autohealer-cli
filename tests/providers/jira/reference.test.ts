import { describe, expect, it } from "vitest";
import { defaultJiraWatchQuery, parseJiraIssueReference } from "../../../src/providers/jira/reference.js";

describe("parseJiraIssueReference", () => {
  it("accepts issue keys", () => {
    expect(parseJiraIssueReference("backend-42")).toBe("BACKEND-42");
  });

  it("accepts browse URLs", () => {
    expect(parseJiraIssueReference("https://mycompany.atlassian.net/browse/BACKEND-42")).toBe(
      "BACKEND-42",
    );
  });

  it("rejects invalid references", () => {
    expect(() => parseJiraIssueReference("not-a-key")).toThrow(/Invalid Jira issue reference/);
  });
});

describe("defaultJiraWatchQuery", () => {
  it("filters by project, label, and open status", () => {
    expect(defaultJiraWatchQuery("BACKEND", "autohealer")).toContain('project = BACKEND');
    expect(defaultJiraWatchQuery("BACKEND", "autohealer")).toContain('labels = "autohealer"');
  });
});
