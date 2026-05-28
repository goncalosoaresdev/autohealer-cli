import { describe, expect, it, vi } from "vitest";
import { TeamsNotifier } from "../../src/notifications/teams/teams-notifier.js";

describe("TeamsNotifier", () => {
  it("posts Adaptive Card messages to the configured webhook", async () => {
    const fetchMock = vi.fn(async () => new Response("1", { status: 200 }));
    const notifier = new TeamsNotifier({
      webhookUrl: "https://teams.example/webhook",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await notifier.send({
      title: "Run started",
      description: "Issue title",
      fields: [{ name: "Workflow", value: "backend" }],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://teams.example/webhook",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: expect.stringContaining('"version":"1.4"'),
      }),
    );
  });

  it("throws on failed webhook responses", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 403 }));
    const notifier = new TeamsNotifier({
      webhookUrl: "https://teams.example/webhook",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      notifier.send({
        title: "Run failed",
      }),
    ).rejects.toThrow("Teams notification failed with HTTP 403.");
  });
});
