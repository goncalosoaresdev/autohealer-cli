import { describe, expect, it } from "vitest";
import {
  buildJiraWatchQuery,
  defaultJiraWatchQuery,
} from "../../../src/providers/jira/watch-query.js";

describe("buildJiraWatchQuery", () => {
  it("builds a scoped default JQL query", () => {
    expect(defaultJiraWatchQuery("BACKEND", "autohealer")).toBe(
      'project = BACKEND AND labels = "autohealer" AND statusCategory != Done ORDER BY updated DESC',
    );
  });

  it("merges extra JQL without dropping scope", () => {
    expect(buildJiraWatchQuery("BACKEND", "autohealer", "priority = High")).toBe(
      'project = BACKEND AND labels = "autohealer" AND statusCategory != Done AND (priority = High) ORDER BY updated DESC',
    );
  });

  it("quotes labels that contain spaces", () => {
    expect(buildJiraWatchQuery("BACKEND", "help wanted")).toContain('labels = "help wanted"');
  });
});
