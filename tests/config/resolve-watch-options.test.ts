import { describe, expect, it } from "vitest";
import { resolveWatchOptions } from "../../src/config/resolve-watch-options.js";
import type { IssueConfig } from "../../src/config/schema.js";

const sentryIssue: IssueConfig = {
  provider: "sentry",
  org: "my-org",
  project: "backend-api",
};

describe("resolveWatchOptions", () => {
  it("uses Sentry issue watch defaults when CLI options are omitted", () => {
    const issue: IssueConfig = {
      ...sentryIssue,
      watch: {
        interval_seconds: 120,
        query: "is:unresolved level:error",
        limit: 5,
        in_progress_stale_minutes: 60,
      },
    };

    expect(resolveWatchOptions(issue, {})).toEqual({
      intervalSeconds: 120,
      query: "is:unresolved level:error",
      limit: 5,
      inProgressStaleMinutes: 60,
    });
  });

  it("lets CLI flags override Sentry issue watch settings", () => {
    const issue: IssueConfig = {
      ...sentryIssue,
      watch: {
        interval_seconds: 120,
        query: "is:unresolved",
        limit: 5,
        in_progress_stale_minutes: 60,
      },
    };

    expect(
      resolveWatchOptions(issue, {
        interval: "90",
        query: "is:unresolved is:assigned",
        limit: "3",
      }),
    ).toEqual({
      intervalSeconds: 90,
      query: "is:unresolved is:assigned",
      limit: 3,
      inProgressStaleMinutes: 60,
    });
  });

  it("falls back to built-in Sentry defaults when issue watch config is absent", () => {
    expect(resolveWatchOptions(sentryIssue, {})).toEqual({
      intervalSeconds: 300,
      query: "is:unresolved",
      limit: 10,
      inProgressStaleMinutes: 720,
    });
  });

  it("passes through a time-filtered Sentry query unchanged", () => {
    expect(
      resolveWatchOptions(sentryIssue, {
        query: "is:unresolved lastSeen:-1h",
      }),
    ).toMatchObject({
      query: "is:unresolved lastSeen:-1h",
    });
  });

  it("uses issue.watch.query when the CLI does not pass --query", () => {
    const issue: IssueConfig = {
      ...sentryIssue,
      watch: {
        interval_seconds: 300,
        query: "is:unresolved lastSeen:-1h",
        limit: 10,
        in_progress_stale_minutes: 720,
      },
    };

    expect(resolveWatchOptions(issue, {})).toMatchObject({
      query: "is:unresolved lastSeen:-1h",
    });
  });
});
