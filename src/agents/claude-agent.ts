import { readFile } from "node:fs/promises";

const BUILDER_ALLOWED_TOOLS = "Read,Edit,Glob,Grep,Write";
const REVIEWER_ALLOWED_TOOLS = "Read,Glob,Grep";

export type BuildClaudeAgentArgsInput = {
  isReviewer: boolean;
  reviewJsonSchema?: string;
};

export async function buildClaudeAgentArgs(input: BuildClaudeAgentArgsInput): Promise<string[]> {
  const args = ["--bare", "-p", "--output-format", "json"];

  if (input.isReviewer) {
    args.push("--permission-mode", "dontAsk", "--allowedTools", REVIEWER_ALLOWED_TOOLS);

    if (input.reviewJsonSchema) {
      args.push("--json-schema", input.reviewJsonSchema);
    }
  } else {
    args.push("--permission-mode", "acceptEdits", "--allowedTools", BUILDER_ALLOWED_TOOLS);
  }

  return args;
}

export async function readReviewJsonSchema(schemaPath: string | undefined): Promise<string | undefined> {
  if (!schemaPath) {
    return undefined;
  }

  const content = await readFile(schemaPath, "utf8");
  return minifyJson(content);
}

export function extractClaudePrintOutput(stdout: string): string | undefined {
  const parsed = parseClaudeJson(stdout);

  if (!parsed) {
    const trimmed = stdout.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof parsed.result === "string" && parsed.result.trim()) {
    return parsed.result.trim();
  }

  if (parsed.structured_output !== undefined) {
    return JSON.stringify(parsed.structured_output);
  }

  return undefined;
}

export function extractClaudeStructuredOutput(stdout: string): unknown {
  const parsed = parseClaudeJson(stdout);

  if (!parsed || parsed.structured_output === undefined) {
    return undefined;
  }

  return parsed.structured_output;
}

function parseClaudeJson(stdout: string): Record<string, unknown> | undefined {
  const trimmed = stdout.trim();

  if (!trimmed) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function minifyJson(value: string): string {
  return JSON.stringify(JSON.parse(value) as unknown);
}
