import { describe, expect, it, vi } from "vitest";
import { TelegramNotifier } from "../../src/notifications/telegram/telegram-notifier.js";

describe("TelegramNotifier", () => {
  it("posts formatted messages to the Telegram Bot API", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: true }, { status: 200 }),
    );
    const notifier = new TelegramNotifier({
      botToken: "123456789:ABCDEF",
      chatId: "-1001234567890",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await notifier.send({
      title: "Run started",
      description: "Issue title",
      fields: [{ name: "Workflow", value: "backend" }],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.telegram.org/bot123456789:ABCDEF/sendMessage",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          chat_id: "-1001234567890",
          text: "<b>Run started</b>\n\nIssue title\n\n<b>Workflow</b>\nbackend",
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      }),
    );
  });

  it("throws on failed Telegram API responses", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ description: "Unauthorized" }, { status: 401 }),
    );
    const notifier = new TelegramNotifier({
      botToken: "123456789:ABCDEF",
      chatId: "12345",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      notifier.send({
        title: "Run failed",
      }),
    ).rejects.toThrow("Telegram notification failed: Unauthorized");
  });
});
