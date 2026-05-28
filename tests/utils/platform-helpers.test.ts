import { describe, expect, it } from "vitest";
import { resolveAgentExecutable } from "../../src/agents/agent-commands.js";
import { issueFollowUpSideEffectLabel } from "../../src/providers/issue-follow-up-label.js";
import { commandExistsSync } from "../../src/utils/command.js";

describe("commandExistsSync", () => {
  it("finds common commands on the current platform", () => {
    expect(commandExistsSync(process.platform === "win32" ? "where.exe" : "node")).toBe(true);
  });

  it("returns false for missing commands", () => {
    expect(commandExistsSync("autohealer-definitely-missing-binary-xyz")).toBe(false);
  });
});

describe("resolveAgentExecutable", () => {
  it("maps agent types to CLI binaries", () => {
    expect(resolveAgentExecutable("codex")).toBe("codex");
    expect(resolveAgentExecutable("cursor")).toBe("agent");
    expect(resolveAgentExecutable("copilot")).toBe("copilot");
  });
});

describe("issueFollowUpSideEffectLabel", () => {
  it("uses provider-specific labels", () => {
    expect(issueFollowUpSideEffectLabel("discord")).toBe("Discord thread reply");
    expect(issueFollowUpSideEffectLabel("jira")).toBe("Jira comment");
    expect(issueFollowUpSideEffectLabel("github")).toBe("GitHub issue comment");
    expect(issueFollowUpSideEffectLabel("sentry")).toBe("Issue follow-up");
  });
});
