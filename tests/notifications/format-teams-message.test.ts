import { describe, expect, it } from "vitest";
import { formatTeamsMessage } from "../../src/notifications/format-teams-message.js";

describe("formatTeamsMessage", () => {
  it("maps title, description, and fields to an Adaptive Card envelope", () => {
    const payload = formatTeamsMessage({
      title: "Autohealer run started",
      description: "Fix login timeout",
      fields: [
        { name: "Workflow", value: "backend" },
        { name: "Repository", value: "org/repo" },
      ],
    });

    expect(payload.type).toBe("message");
    expect(payload.attachments).toHaveLength(1);
    expect(payload.attachments[0]?.contentType).toBe("application/vnd.microsoft.card.adaptive");

    const content = payload.attachments[0]?.content;
    expect(content?.type).toBe("AdaptiveCard");
    expect(content?.version).toBe("1.4");
    expect(content?.body).toEqual([
      {
        type: "TextBlock",
        text: "Autohealer run started",
        size: "Large",
        weight: "Bolder",
        wrap: true,
      },
      {
        type: "TextBlock",
        text: "Fix login timeout",
        wrap: true,
        isSubtle: true,
      },
      {
        type: "FactSet",
        facts: [
          { title: "Workflow", value: "backend" },
          { title: "Repository", value: "org/repo" },
        ],
      },
    ]);
  });

  it("omits description and facts when empty", () => {
    const payload = formatTeamsMessage({
      title: "Autohealer run failed",
    });

    expect(payload.attachments[0]?.content.body).toEqual([
      {
        type: "TextBlock",
        text: "Autohealer run failed",
        size: "Large",
        weight: "Bolder",
        wrap: true,
      },
    ]);
  });

  it("truncates long field values", () => {
    const payload = formatTeamsMessage({
      title: "Run failed",
      fields: [{ name: "Detail", value: "x".repeat(2000) }],
    });

    const facts = payload.attachments[0]?.content.body.at(-1) as {
      facts: Array<{ value: string }>;
    };

    expect(facts.facts[0]?.value).toHaveLength(1000);
    expect(facts.facts[0]?.value.endsWith("...")).toBe(true);
  });
});
