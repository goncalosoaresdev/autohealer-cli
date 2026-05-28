import { describe, expect, it, vi } from "vitest";
import { DiscordForumProvider } from "../../../src/providers/discord/discord-forum-provider.js";
import { DiscordIssueRunFollowUp } from "../../../src/providers/discord/issue-follow-up.js";

describe("Discord thread replies", () => {
  it("posts a message to the support thread", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/messages") && init?.method === "POST") {
        return new Response(null, { status: 200 });
      }

      return new Response(JSON.stringify({ id: "forum", available_tags: [{ id: "t1", name: "autohealer" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const provider = new DiscordForumProvider({
      botToken: "bot-token",
      guildId: "guild-1",
      forumChannelId: "forum-channel",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await provider.sendThreadMessage("111222333444555666", "Hello from Autohealer");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://discord.com/api/v10/channels/111222333444555666/messages",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ content: "Hello from Autohealer" }),
      }),
    );
  });

  it("sends pull request follow-up through IssueRunFollowUp", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/messages") && init?.method === "POST") {
        return new Response(null, { status: 200 });
      }

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    });

    const provider = new DiscordForumProvider({
      botToken: "bot-token",
      guildId: "guild-1",
      forumChannelId: "forum-channel",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const followUp = new DiscordIssueRunFollowUp(provider);

    await followUp.onPullRequestCreated(
      {
        id: "111222333444555666",
        provider: "discord",
        title: "Support post",
        metadata: {},
      },
      "https://github.com/org/repo/pull/42",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://discord.com/api/v10/channels/111222333444555666/messages",
      expect.objectContaining({
        method: "POST",
      }),
    );
  });
});
