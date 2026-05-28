import { describe, expect, it } from "vitest";
import { createIssueRunFollowUp } from "../../src/providers/issue-service.js";
import type { AutohealerConfig, WorkflowConfig } from "../../src/config/schema.js";

const discordWorkflow: WorkflowConfig = {
  issue: {
    provider: "discord",
    guild_id: "guild-1",
    forum_channel_id: "forum-channel",
    run_tag: "autohealer",
    thread_replies: true,
  },
  repo: { provider: "github", name: "org/repo" },
  agents: ["builder"],
  notify: { discord: { webhook_url: "https://discord.example/webhook" } },
  cleanup_after_success: false,
};

const defaults: AutohealerConfig["defaults"] = {
  max_review_cycles: 3,
  agent_timeout_seconds: 1800,
  validation_timeout_seconds: 600,
  discord_bot_token: "bot-token",
};

describe("createIssueRunFollowUp", () => {
  it("returns Discord follow-up when thread replies are enabled", () => {
    expect(createIssueRunFollowUp(discordWorkflow, defaults)).toBeDefined();
  });

  it("returns undefined when thread replies are disabled", () => {
    expect(
      createIssueRunFollowUp(
        {
          ...discordWorkflow,
          issue: {
            provider: "discord",
            guild_id: "guild-1",
            forum_channel_id: "forum-channel",
            run_tag: "autohealer",
            thread_replies: false,
          },
        },
        defaults,
      ),
    ).toBeUndefined();
  });

  it("returns undefined for Sentry workflows", () => {
    expect(
      createIssueRunFollowUp(
        {
          ...discordWorkflow,
          issue: { provider: "sentry", org: "o", project: "p" },
        },
        { ...defaults, sentry_token: "sentry-token" },
      ),
    ).toBeUndefined();
  });
});
