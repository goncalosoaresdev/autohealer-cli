import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildClaudeAgentArgs,
  extractClaudePrintOutput,
  extractClaudeStructuredOutput,
  readReviewJsonSchema,
} from "../../src/agents/claude-agent.js";

describe("buildClaudeAgentArgs", () => {
  it("uses bare headless mode with acceptEdits for builders", async () => {
    expect(await buildClaudeAgentArgs({ isReviewer: false })).toEqual([
      "--bare",
      "-p",
      "--output-format",
      "json",
      "--permission-mode",
      "acceptEdits",
      "--allowedTools",
      "Read,Edit,Glob,Grep,Write",
    ]);
  });

  it("uses dontAsk and json-schema for reviewers", async () => {
    const schema = '{"type":"object","properties":{"status":{"type":"string"}},"required":["status"]}';

    expect(await buildClaudeAgentArgs({ isReviewer: true, reviewJsonSchema: schema })).toEqual([
      "--bare",
      "-p",
      "--output-format",
      "json",
      "--permission-mode",
      "dontAsk",
      "--allowedTools",
      "Read,Glob,Grep",
      "--json-schema",
      schema,
    ]);
  });
});

describe("extractClaudePrintOutput", () => {
  it("extracts the text result from json stdout", () => {
    expect(
      extractClaudePrintOutput(
        JSON.stringify({
          result: "Patched null guard.",
          session_id: "abc",
        }),
      ),
    ).toBe("Patched null guard.");
  });

  it("falls back to structured_output as json text", () => {
    const structured = {
      status: "approved",
      summary: "Looks good.",
      required_changes: [],
      notes: [],
    };

    expect(
      extractClaudePrintOutput(
        JSON.stringify({
          structured_output: structured,
        }),
      ),
    ).toBe(JSON.stringify(structured));
  });
});

describe("extractClaudeStructuredOutput", () => {
  it("returns structured_output when present", () => {
    const structured = {
      status: "needs_changes",
      summary: "Add test.",
      required_changes: ["Add regression test"],
      notes: [],
    };

    expect(
      extractClaudeStructuredOutput(
        JSON.stringify({
          structured_output: structured,
        }),
      ),
    ).toEqual(structured);
  });
});

describe("readReviewJsonSchema", () => {
  it("minifies review schema files for --json-schema", async () => {
    const schema = await readReviewJsonSchema(
      join(process.cwd(), "src/agents/review-output-schema.json"),
    );

    expect(schema).toContain('"status"');
    expect(schema).not.toContain("\n");
  });
});
