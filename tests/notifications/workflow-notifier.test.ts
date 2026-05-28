import { describe, expect, it } from "vitest";
import { createWorkflowNotifiers } from "../../src/notifications/workflow-notifier.js";

describe("createWorkflowNotifiers", () => {
  it("creates Discord and Telegram notifiers when both are configured", () => {
    const notifiers = createWorkflowNotifiers({
      discord: { webhook_url: "https://discord.example/webhook" },
      telegram: { bot_token: "123456789:ABCDEF", chat_id: "12345" },
    });

    expect(notifiers).toHaveLength(2);
  });

  it("creates only Telegram when Discord is omitted", () => {
    const notifiers = createWorkflowNotifiers({
      telegram: { bot_token: "123456789:ABCDEF", chat_id: "12345" },
    });

    expect(notifiers).toHaveLength(1);
  });

  it("creates Teams when configured", () => {
    const notifiers = createWorkflowNotifiers({
      teams: { webhook_url: "https://teams.example/webhook" },
    });

    expect(notifiers).toHaveLength(1);
  });
});
