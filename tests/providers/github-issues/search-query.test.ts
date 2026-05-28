import { describe, expect, it } from "vitest";
import {
  buildGithubWatchSearchQuery,
  defaultGithubWatchSearchQuery,
} from "../../../src/providers/github-issues/search-query.js";

describe("buildGithubWatchSearchQuery", () => {
  it("builds a scoped default search query", () => {
    expect(defaultGithubWatchSearchQuery("my-org/backend-api", "autohealer")).toBe(
      "repo:my-org/backend-api is:issue is:open label:autohealer",
    );
  });

  it("merges extra search qualifiers without dropping scope", () => {
    expect(buildGithubWatchSearchQuery("my-org/backend-api", "autohealer", "assignee:@me")).toBe(
      "repo:my-org/backend-api is:issue is:open label:autohealer assignee:@me",
    );
  });

  it("quotes labels that contain spaces", () => {
    expect(buildGithubWatchSearchQuery("my-org/backend-api", "help wanted")).toBe(
      'repo:my-org/backend-api is:issue is:open label:"help wanted"',
    );
  });
});
