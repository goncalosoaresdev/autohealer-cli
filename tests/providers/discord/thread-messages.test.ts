import { describe, expect, it } from "vitest";
import {
  formatThreadPullRequestMessage,
  formatThreadRunFailedMessage,
  formatThreadRunStartedMessage,
} from "../../../src/providers/discord/thread-messages.js";

describe("Discord thread reply messages", () => {
  it("formats run started message", () => {
    expect(formatThreadRunStartedMessage()).toContain("Autohealer");
    expect(formatThreadRunStartedMessage()).toContain("draft pull request");
  });

  it("formats run failed message with redacted secrets", () => {
    const message = formatThreadRunFailedMessage(
      {
        reason: "Validation failed with token gh-secret",
        details: [{ name: "Output", value: "Bearer sentry-secret" }],
      },
      ["gh-secret", "sentry-secret"],
    );

    expect(message).toContain("could not complete a fix");
    expect(message).not.toContain("gh-secret");
    expect(message).not.toContain("sentry-secret");
  });

  it("formats pull request message", () => {
    expect(formatThreadPullRequestMessage("https://github.com/org/repo/pull/1")).toContain(
      "https://github.com/org/repo/pull/1",
    );
  });
});
