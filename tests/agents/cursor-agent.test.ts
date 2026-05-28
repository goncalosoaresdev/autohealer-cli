import { describe, expect, it } from "vitest";
import { buildCursorAgentArgs, extractCursorPrintOutput } from "../../src/agents/cursor-agent.js";

describe("buildCursorAgentArgs", () => {
  it("uses write mode for builders", () => {
    expect(buildCursorAgentArgs(false)).toEqual([
      "--print",
      "--trust",
      "--output-format",
      "json",
      "--force",
    ]);
  });

  it("uses plan mode for reviewers", () => {
    expect(buildCursorAgentArgs(true)).toEqual([
      "--print",
      "--trust",
      "--output-format",
      "json",
      "--mode",
      "plan",
    ]);
  });
});

describe("extractCursorPrintOutput", () => {
  it("extracts the result field from json output", () => {
    expect(
      extractCursorPrintOutput(
        JSON.stringify({
          result: '{"status":"needs_changes","summary":"Adjust defaults.","required_changes":[]}',
        }),
      ),
    ).toBe('{"status":"needs_changes","summary":"Adjust defaults.","required_changes":[]}');
  });

  it("falls back to raw stdout when json parsing fails", () => {
    expect(extractCursorPrintOutput("plain text response")).toBe("plain text response");
  });
});
