import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { writeAgentContract } from "../../src/agents/agent-contract.js";

const issue = {
  id: "123",
  provider: "sentry" as const,
  title: "TypeError in users.show",
  url: "https://sentry.example/issues/123",
  level: "error",
  culprit: "users.show",
  stacktrace: "src/users.ts:42 in showUser",
  metadata: {},
};

describe("writeAgentContract", () => {
  it("writes builder instructions with injected snippets and speed-focused rules", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    await mkdir(join(workspacePath, "src"), { recursive: true });
    await writeFile(
      join(workspacePath, "src/users.ts"),
      Array.from({ length: 50 }, (_, index) => `const line${index + 1} = ${index + 1};`).join("\n"),
      "utf8",
    );

    const files = await writeAgentContract({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: {
        type: "codex",
        goal: "fix_issue",
        instances: 1,
      },
      issue,
    });

    const issueText = await readFile(files.issuePath, "utf8");
    expect(issueText).toContain("TypeError in users.show");
    expect(issueText).toContain("Likely Target Files");
    expect(issueText).toContain("src/users.ts");

    const instructions = await readFile(files.instructionsPath, "utf8");
    const normalizedInstructions = instructions.replaceAll("\\", "/");
    expect(instructions).toContain("Issue Summary");
    expect(instructions).toContain("Source Snippets");
    expect(instructions).toContain("### src/users.ts (around line 42)");
    expect(instructions).toContain("42: const line42 = 42;");
    expect(instructions).toContain("Target files:");
    expect(instructions).toContain("src/users.ts");
    expect(instructions).toContain("Fix only the issue described in this prompt.");
    expect(instructions).not.toContain(".autohealer/issue.md");
    expect(normalizedInstructions).toContain(".autohealer/builder.result.json");
    expect(instructions).toContain("Do not read other files unless the fix is blocked");
    expect(instructions).toContain("Do not run tests");
    expect(instructions).toContain("`php artisan`");
    expect(instructions).toContain("Do not refactor unrelated code");
    expect(instructions).not.toContain("touching at most");
    expect(instructions).toContain('"status": "fixed"');
  });

  it("writes builder revision instructions with review feedback", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));

    const files = await writeAgentContract({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: {
        type: "codex",
        goal: "fix_issue",
        instances: 1,
      },
      issue,
      builderCycle: 2,
      reviewFeedback: {
        reviewCycle: 1,
        decisions: [
          {
            status: "needs_changes",
            summary: "Default dump flag is risky.",
            requiredChanges: ["Make the dump option opt-in."],
          },
        ],
      },
    });

    const instructions = await readFile(files.instructionsPath, "utf8");
    expect(files.resultPath).toContain("builder.cycle-2.result.json");
    expect(instructions).toContain("## Review Feedback");
    expect(instructions).toContain("cycle 1");
    expect(instructions).toContain("Make the dump option opt-in.");
    expect(instructions).toContain("Rules for this revision:");
  });

  it("writes read-only reviewer instructions", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));

    const files = await writeAgentContract({
      workspacePath,
      workflowName: "backend",
      agentName: "reviewer",
      agent: {
        type: "codex",
        goal: "review_patch",
        instances: 1,
      },
      issue,
      patchDiff: "diff --git a/src/users.ts b/src/users.ts",
    });

    const instructions = await readFile(files.instructionsPath, "utf8");
    await expect(readFile(join(workspacePath, ".autohealer", "patch.diff"), "utf8")).resolves.toContain("diff --git");
    expect(instructions).toContain("Do not modify source files");
    expect(instructions).toContain("Patch Summary");
    expect(instructions).toContain("diff --git");
    expect(instructions).not.toContain("Source Snippets");
    expect(instructions).toContain('"required_changes": []');
    expect(instructions).toContain('"status": "approved"');
  });
});
