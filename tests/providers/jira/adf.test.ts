import { describe, expect, it } from "vitest";
import { adfToMarkdown, markdownToAdfDocument } from "../../../src/providers/jira/adf.js";

describe("adf helpers", () => {
  it("converts simple ADF paragraphs to markdown", () => {
    const markdown = adfToMarkdown({
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Null pointer in checkout." }],
        },
      ],
    });

    expect(markdown).toBe("Null pointer in checkout.\n");
  });

  it("builds ADF documents from markdown paragraphs", () => {
    const document = markdownToAdfDocument("Run started.\n\nSee logs.");

    expect(document).toMatchObject({
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Run started." }],
        },
        {
          type: "paragraph",
          content: expect.any(Array),
        },
      ],
    });
  });
});
