import { describe, expect, it } from "vitest";
import { buildOpencodeAgentArgs, extractOpencodePrintOutput } from "../../src/agents/opencode-agent.js";

describe("buildOpencodeAgentArgs", () => {
  it("uses write permissions for builders", () => {
    expect(buildOpencodeAgentArgs(false)).toEqual(["run", "--format", "json", "--dangerously-skip-permissions"]);
  });

  it("uses the plan agent for reviewers", () => {
    expect(buildOpencodeAgentArgs(true)).toEqual(["run", "--format", "json", "--agent", "plan"]);
  });
});

describe("extractOpencodePrintOutput", () => {
  it("extracts the last text event from json lines", () => {
    const stdout = [
      '{"type":"step_start"}',
      '{"type":"text","part":{"text":"{\\"status\\":\\"fixed\\",\\"summary\\":\\"ok\\"}"}}',
      '{"type":"step_finish"}',
    ].join("\n");

    expect(extractOpencodePrintOutput(stdout)).toBe('{"status":"fixed","summary":"ok"}');
  });
});
