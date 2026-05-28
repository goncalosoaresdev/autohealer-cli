import { describe, expect, it } from "vitest";
import { buildCopilotAgentArgs, extractCopilotPrintOutput } from "../../src/agents/copilot-agent.js";

describe("copilot agent adapter", () => {
  it("builds non-interactive builder args with write permissions", () => {
    expect(buildCopilotAgentArgs(false, "Fix the issue.")).toEqual([
      "-p",
      "Fix the issue.",
      "-s",
      "--no-ask-user",
      "--allow-tool=write,shell",
    ]);
  });

  it("builds non-interactive reviewer args in plan mode", () => {
    expect(buildCopilotAgentArgs(true, "Review the patch.")).toEqual([
      "-p",
      "Review the patch.",
      "-s",
      "--no-ask-user",
      "--mode",
      "plan",
    ]);
  });

  it("extracts silent prompt output", () => {
    expect(extractCopilotPrintOutput("\nDone.\n")).toBe("Done.");
    expect(extractCopilotPrintOutput("   ")).toBeUndefined();
  });
});
