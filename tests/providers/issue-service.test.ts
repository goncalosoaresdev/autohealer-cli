import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWorkflowIssue, MissingRunTagError } from "../../src/providers/index.js";
import type { AutohealerConfig, WorkflowConfig } from "../../src/config/schema.js";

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

const defaults: AutohealerConfig["defaults"] = {
  max_review_cycles: 3,
  agent_timeout_seconds: 1800,
  validation_timeout_seconds: 600,
  discord_bot_token: "bot-token",
};

describe("loadWorkflowIssue", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects Discord threads without the run tag unless forced", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/channels/forum-channel")) {
        return new Response(
          JSON.stringify({
            id: "forum-channel",
            available_tags: [{ id: "tag-autohealer", name: "autohealer" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url.endsWith("/channels/111222333444555666")) {
        return new Response(
          JSON.stringify({
            id: "111222333444555666",
            parent_id: "forum-channel",
            name: "Missing tag",
            applied_tags: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      loadWorkflowIssue({
        workflow: discordWorkflow,
        defaults,
        issueReference: "111222333444555666",
      }),
    ).rejects.toBeInstanceOf(MissingRunTagError);
  });

  it("allows Discord threads without the run tag when forced", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/channels/forum-channel")) {
        return new Response(
          JSON.stringify({
            id: "forum-channel",
            available_tags: [{ id: "tag-autohealer", name: "autohealer" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url.endsWith("/channels/111222333444555666")) {
        return new Response(
          JSON.stringify({
            id: "111222333444555666",
            parent_id: "forum-channel",
            name: "Forced run",
            applied_tags: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    const loaded = await loadWorkflowIssue({
      workflow: discordWorkflow,
      defaults,
      issueReference: "111222333444555666",
      force: true,
    });

    expect(loaded.issue.id).toBe("111222333444555666");
    expect(loaded.timerLabel).toBe("discord");
  });
});
