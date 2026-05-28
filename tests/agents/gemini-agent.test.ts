import { describe, expect, it } from "vitest";
import { buildGeminiAgentArgs, extractGeminiPrintOutput } from "../../src/agents/gemini-agent.js";

describe("buildGeminiAgentArgs", () => {
  it("uses yolo mode for builders", () => {
    expect(buildGeminiAgentArgs(false)).toEqual([
      "--prompt",
      "",
      "--output-format",
      "json",
      "--skip-trust",
      "--approval-mode",
      "yolo",
    ]);
  });

  it("uses plan mode for reviewers", () => {
    expect(buildGeminiAgentArgs(true)).toEqual([
      "--prompt",
      "",
      "--output-format",
      "json",
      "--skip-trust",
      "--approval-mode",
      "plan",
    ]);
  });
});

describe("extractGeminiPrintOutput", () => {
  it("extracts the response field from json output", () => {
    expect(
      extractGeminiPrintOutput(
        JSON.stringify({
          response: '{"status":"approved","summary":"Looks good.","required_changes":[]}',
        }),
      ),
    ).toBe('{"status":"approved","summary":"Looks good.","required_changes":[]}');
  });
});
