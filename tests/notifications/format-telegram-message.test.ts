import { describe, expect, it } from "vitest";
import { formatTelegramMessage } from "../../src/notifications/format-telegram-message.js";

describe("formatTelegramMessage", () => {
  it("escapes HTML in dynamic content", () => {
    const text = formatTelegramMessage({
      title: "Run <failed>",
      description: "Token & secret <value>",
      fields: [{ name: "Log", value: "line <1>" }],
    });

    expect(text).toContain("<b>Run &lt;failed&gt;</b>");
    expect(text).toContain("Token &amp; secret &lt;value&gt;");
    expect(text).toContain("<b>Log</b>");
    expect(text).toContain("line &lt;1&gt;");
  });
});
