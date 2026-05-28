type AdfNode = {
  type?: unknown;
  text?: unknown;
  content?: unknown;
  attrs?: unknown;
};

export function adfToMarkdown(adf: unknown): string | undefined {
  if (!adf || typeof adf !== "object") {
    return undefined;
  }

  const lines = renderAdfNodes((adf as AdfNode).content);

  if (lines.length === 0) {
    return undefined;
  }

  return `${lines.join("\n").trim()}\n`;
}

export function markdownToAdfDocument(markdown: string): Record<string, unknown> {
  const paragraphs = markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return emptyAdfDocument();
  }

  return {
    type: "doc",
    version: 1,
    content: paragraphs.map((paragraph) => ({
      type: "paragraph",
      content: splitLinesToTextNodes(paragraph),
    })),
  };
}

function emptyAdfDocument(): Record<string, unknown> {
  return {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "" }],
      },
    ],
  };
}

function splitLinesToTextNodes(text: string): Array<Record<string, unknown>> {
  const lines = text.split("\n");

  if (lines.length === 1) {
    return [{ type: "text", text: lines[0] ?? "" }];
  }

  const nodes: Array<Record<string, unknown>> = [];

  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) {
      nodes.push({ type: "hardBreak" });
    }

    nodes.push({ type: "text", text: lines[index] ?? "" });
  }

  return nodes;
}

function renderAdfNodes(content: unknown): string[] {
  if (!Array.isArray(content)) {
    return [];
  }

  const lines: string[] = [];

  for (const node of content) {
    if (!node || typeof node !== "object") {
      continue;
    }

    const block = node as AdfNode;
    const type = typeof block.type === "string" ? block.type : "";

    if (type === "paragraph") {
      const text = renderInlineNodes(block.content);

      if (text) {
        lines.push(text);
      }

      continue;
    }

    if (type === "heading") {
      const text = renderInlineNodes(block.content);

      if (text) {
        lines.push(text);
      }

      continue;
    }

    if (type === "codeBlock") {
      const text = renderInlineNodes(block.content);

      if (text) {
        lines.push("```", text, "```");
      }

      continue;
    }

    if (type === "bulletList" || type === "orderedList") {
      lines.push(...renderList(block.content, type === "orderedList"));
      continue;
    }

    if (type === "blockquote") {
      const nested = renderAdfNodes(block.content)
        .map((line) => `> ${line}`)
        .join("\n");

      if (nested) {
        lines.push(nested);
      }
    }
  }

  return lines;
}

function renderList(content: unknown, ordered: boolean): string[] {
  if (!Array.isArray(content)) {
    return [];
  }

  const lines: string[] = [];
  let index = 1;

  for (const item of content) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const listItem = item as AdfNode;

    if (listItem.type !== "listItem" || !Array.isArray(listItem.content)) {
      continue;
    }

    const text = renderAdfNodes(listItem.content).join(" ");
    const prefix = ordered ? `${index}.` : "-";
    lines.push(`${prefix} ${text}`);
    index += 1;
  }

  return lines;
}

function renderInlineNodes(content: unknown): string {
  if (!Array.isArray(content)) {
    return "";
  }

  const parts: string[] = [];

  for (const node of content) {
    if (!node || typeof node !== "object") {
      continue;
    }

    const inline = node as AdfNode;
    const type = typeof inline.type === "string" ? inline.type : "";

    if (type === "text" && typeof inline.text === "string") {
      parts.push(inline.text);
      continue;
    }

    if (type === "hardBreak") {
      parts.push("\n");
      continue;
    }

    if (type === "code" && typeof inline.text === "string") {
      parts.push(`\`${inline.text}\``);
      continue;
    }

    if (type === "emoji" && isRecord(inline.attrs) && typeof inline.attrs.shortName === "string") {
      parts.push(inline.attrs.shortName);
    }
  }

  return parts.join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
