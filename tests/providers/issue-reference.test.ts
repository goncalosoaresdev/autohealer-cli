import { describe, expect, it } from "vitest";
import { parseIssueReference } from "../../src/providers/issue-reference.js";
import type { WorkflowConfig } from "../../src/config/schema.js";

const sentryWorkflow: WorkflowConfig = {
  issue: {
    provider: "sentry",
    org: "my-org",
    project: "backend-api",
  },
  repo: {
    provider: "github",
    name: "my-org/backend-api",
  },
  agents: ["builder"],
  notify: {
    discord: {
      webhook_url: "https://discord.example/webhook",
    },
  },
};

describe("parseIssueReference", () => {
  it("accepts numeric Sentry issue ids", () => {
    expect(parseIssueReference(sentryWorkflow, "123456789")).toEqual({
      provider: "sentry",
      id: "123456789",
      original: "123456789",
    });
  });

  it("extracts numeric Sentry issue ids from issue URLs", () => {
    expect(parseIssueReference(sentryWorkflow, "https://my-org.sentry.io/issues/123456789/?project=42")).toEqual({
      provider: "sentry",
      id: "123456789",
      original: "https://my-org.sentry.io/issues/123456789/?project=42",
    });
  });

  it("rejects unsupported Sentry issue references with an actionable message", () => {
    expect(() => parseIssueReference(sentryWorkflow, "BACKEND-123")).toThrow(
      "Use the numeric issue id or paste the full Sentry issue URL",
    );
  });
});

const discordWorkflow: WorkflowConfig = {
  issue: {
    provider: "discord",
    guild_id: "guild-1",
    forum_channel_id: "forum-channel",
    run_tag: "autohealer",
  },
  repo: {
    provider: "github",
    name: "my-org/backend-api",
  },
  agents: ["builder"],
  notify: {
    discord: {
      webhook_url: "https://discord.example/webhook",
    },
  },
  cleanup_after_success: false,
};

describe("parseIssueReference for Discord", () => {
  it("accepts numeric Discord thread ids", () => {
    expect(parseIssueReference(discordWorkflow, "987654321012345678")).toEqual({
      provider: "discord",
      id: "987654321012345678",
      original: "987654321012345678",
    });
  });

  it("extracts Discord thread ids from thread URLs", () => {
    expect(
      parseIssueReference(
        discordWorkflow,
        "https://discord.com/channels/111222333444555666/777888999000111222/987654321012345678",
      ),
    ).toEqual({
      provider: "discord",
      id: "987654321012345678",
      original: "https://discord.com/channels/111222333444555666/777888999000111222/987654321012345678",
    });
  });
});
