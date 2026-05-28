import { describe, expect, it, vi } from "vitest";
import { DiscordForumProvider, buildThreadUrl } from "../../src/providers/discord/discord-forum-provider.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
    },
  });
}

describe("DiscordForumProvider", () => {
  it("lists active forum threads with the configured run tag", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/channels/forum-channel")) {
        return jsonResponse(200, {
          id: "forum-channel",
          available_tags: [{ id: "tag-autohealer", name: "autohealer" }],
        });
      }

      return jsonResponse(200, {
        threads: [
          {
            id: "thread-1",
            parent_id: "forum-channel",
            name: "Checkout 500 error",
            applied_tags: ["tag-autohealer"],
          },
          {
            id: "thread-2",
            parent_id: "forum-channel",
            name: "Billing question",
            applied_tags: ["tag-other"],
          },
          {
            id: "thread-3",
            parent_id: "other-channel",
            name: "Wrong channel",
            applied_tags: ["tag-autohealer"],
          },
        ],
      });
    });

    const provider = new DiscordForumProvider({
      botToken: "bot-token",
      guildId: "guild-1",
      forumChannelId: "forum-channel",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const threads = await provider.listTaggedThreads({ limit: 10 });

    expect(threads).toEqual([
      {
        id: "thread-1",
        title: "Checkout 500 error",
        url: buildThreadUrl("guild-1", "forum-channel", "thread-1"),
      },
    ]);
  });

  it("normalizes a tagged forum thread into an Issue", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/channels/forum-channel")) {
        return jsonResponse(200, {
          id: "forum-channel",
          available_tags: [{ id: "tag-autohealer", name: "autohealer" }],
        });
      }

      if (url.endsWith("/channels/thread-1")) {
        return jsonResponse(200, {
          id: "thread-1",
          parent_id: "forum-channel",
          name: "Checkout 500 error",
          applied_tags: ["tag-autohealer"],
          thread_metadata: {
            archived: false,
            locked: false,
          },
        });
      }

      return jsonResponse(200, [
        {
          id: "message-2",
          content: "Here is the stack trace from app/Http/CheckoutController.php",
          timestamp: "2026-05-25T12:00:00.000Z",
          author: { id: "user-2", username: "support-user" },
        },
        {
          id: "thread-1",
          content: "Checkout started failing after deploy",
          timestamp: "2026-05-25T11:00:00.000Z",
          author: { id: "user-1", username: "customer" },
        },
      ]);
    });

    const provider = new DiscordForumProvider({
      botToken: "bot-token",
      guildId: "guild-1",
      forumChannelId: "forum-channel",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const issue = await provider.fetchIssue("thread-1");

    expect(issue.provider).toBe("discord");
    expect(issue.id).toBe("thread-1");
    expect(issue.title).toBe("Checkout 500 error");
    expect(issue.metadata.runTagApplied).toBe(true);
    expect(issue.metadata.conversationMarkdown).toContain("Checkout started failing after deploy");
    expect(issue.metadata.conversationMarkdown).toContain("CheckoutController.php");
  });

  it("throws when the configured run tag does not exist on the forum channel", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, {
        id: "forum-channel",
        available_tags: [{ id: "tag-bug", name: "bug" }],
      }),
    );

    const provider = new DiscordForumProvider({
      botToken: "bot-token",
      guildId: "guild-1",
      forumChannelId: "forum-channel",
      runTag: "autohealer",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(provider.listTaggedThreads()).rejects.toThrow('Discord forum tag "autohealer" was not found');
  });
});
