import { describe, expect, it, vi } from "vitest";
import { DiscordNotifier } from "../../src/notifications/discord/discord-notifier.js";

describe("DiscordNotifier", () => {
  it("posts embed messages to the configured webhook", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const notifier = new DiscordNotifier({
      webhookUrl: "https://discord.example/webhook",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await notifier.send({
      title: "Run started",
      description: "Issue title",
      fields: [{ name: "Workflow", value: "backend" }],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://discord.example/webhook",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          embeds: [
            {
              title: "Run started",
              description: "Issue title",
              fields: [{ name: "Workflow", value: "backend" }],
            },
          ],
        }),
      }),
    );
  });

  it("throws on failed webhook responses", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    const notifier = new DiscordNotifier({
      webhookUrl: "https://discord.example/webhook",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      notifier.send({
        title: "Run failed",
      }),
    ).rejects.toThrow("Discord notification failed with HTTP 500.");
  });
});
