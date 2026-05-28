import { describe, expect, it } from "vitest";
import { parseGithubIssueReference } from "../../../src/providers/github-issues/reference.js";

describe("parseGithubIssueReference", () => {
  it("accepts issue numbers", () => {
    expect(parseGithubIssueReference("42", "my-org/backend-api")).toBe("42");
  });

  it("accepts repository issue URLs", () => {
    expect(
      parseGithubIssueReference("https://github.com/my-org/backend-api/issues/42", "my-org/backend-api"),
    ).toBe("42");
  });

  it("rejects invalid references", () => {
    expect(() => parseGithubIssueReference("not-valid", "my-org/backend-api")).toThrow(
      /Invalid GitHub issue reference/,
    );
  });
});
