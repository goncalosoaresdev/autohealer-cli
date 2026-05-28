import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AgentRunner } from "../../src/agents/agent-runner.js";
import type { CommandRunner } from "../../src/utils/command.js";

const issue = {
  id: "123",
  provider: "sentry" as const,
  title: "TypeError in users.show",
  metadata: {},
};

const builderLastMessagePath = /\.autohealer[\\/]builder\.last-message\.md$/;
const reviewSchemaPath = /\.autohealer[\\/]review\.output-schema\.json$/;
const reviewLastMessagePath = /\.autohealer[\\/]review\.reviewer\.last-message\.md$/;

function createRunner(workspacePath: string): CommandRunner {
  return vi.fn(async (command, args = [], options = {}) => {
    if (command === "codex") {
      expect(options.cwd).toBe(workspacePath);
      expect(options.input).toContain("Autohealer");
      const lastMessageIndex = args.indexOf("--output-last-message");
      expect(lastMessageIndex).toBeGreaterThan(-1);
      const lastMessagePath = args[lastMessageIndex + 1];
      await mkdir(join(workspacePath, ".autohealer"), { recursive: true });
      await writeFile(
        join(workspacePath, ".autohealer", "builder.result.json"),
        JSON.stringify({
          status: "fixed",
          summary: "Updated null guard.",
          notes: [],
        }),
        "utf8",
      );
      await writeFile(String(lastMessagePath), "Final concise response", "utf8");

      return {
        command,
        exitCode: 0,
        stdout: "done github-secret",
        stderr: "warning sentry-secret",
      };
    }

    if (command === "git" && args[0] === "diff") {
      return {
        command: [command, ...args].join(" "),
        exitCode: 0,
        stdout: "diff --git a/src/users.ts b/src/users.ts",
        stderr: "",
      };
    }

    return {
      command: [command, ...args].join(" "),
      exitCode: 0,
      stdout: " M src/users.ts\n",
      stderr: "",
    };
  });
}

describe("AgentRunner", () => {
  it("runs the configured local agent command with generated instructions", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock = createRunner(workspacePath);
    const agentRunner = new AgentRunner(runnerMock);
    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: {
        type: "codex",
        goal: "fix_issue",
        instances: 1,
      },
      issue,
      secrets: ["github-secret", "sentry-secret"],
    });

    expect(result.exitCode).toBe(0);
    expect(result.hasChanges).toBe(true);
    expect(result.stdout).toBe("done <redacted>");
    expect(result.stderr).toBe("warning <redacted>");
    expect(result.lastMessage).toBe("Final concise response");
    expect(runnerMock).toHaveBeenCalledWith(
      "codex",
      [
        "exec",
        "--sandbox",
        "workspace-write",
        "--output-last-message",
        expect.stringMatching(builderLastMessagePath),
      ],
      expect.objectContaining({
        cwd: workspacePath,
        input: expect.stringContaining("Issue Summary"),
      }),
    );
  });

  it("uses read-only codex sandbox for reviewer agents", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = [], options = {}) => {
      if (command === "codex") {
        const lastMessageIndex = args.indexOf("--output-last-message");
        const lastMessagePath = args[lastMessageIndex + 1];
        await mkdir(join(workspacePath, ".autohealer"), { recursive: true });
        await writeFile(
          join(workspacePath, ".autohealer", "review.reviewer.result.json"),
          JSON.stringify({
            status: "approved",
            summary: "Patch looks good.",
            required_changes: [],
          }),
          "utf8",
        );
        await writeFile(String(lastMessagePath), "Approved", "utf8");

        return {
          command,
          exitCode: 0,
          stdout: "",
          stderr: "",
        };
      }

      return {
        command: [command, ...args].join(" "),
        exitCode: 0,
        stdout: "",
        stderr: "",
      };
    });
    const agentRunner = new AgentRunner(runnerMock);

    await agentRunner.run({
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
      secrets: [],
    });

    expect(runnerMock).toHaveBeenCalledWith(
      "codex",
      [
        "exec",
        "--sandbox",
        "read-only",
        "--output-schema",
        expect.stringMatching(reviewSchemaPath),
        "--output-last-message",
        expect.stringMatching(reviewLastMessagePath),
      ],
      expect.objectContaining({
        input: expect.stringContaining("Autohealer Review Instructions"),
      }),
    );
  });

  it("runs cursor builder agents in headless json mode", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = [], options = {}) => {
      if (command === "agent") {
        expect(options.cwd).toBe(workspacePath);
        expect(options.input).toContain("Autohealer");
        expect(args).toEqual(["--print", "--trust", "--output-format", "json", "--force"]);

        await mkdir(join(workspacePath, ".autohealer"), { recursive: true });
        await writeFile(
          join(workspacePath, ".autohealer", "builder.result.json"),
          JSON.stringify({
            status: "fixed",
            summary: "Patched config.",
            required_changes: [],
          }),
          "utf8",
        );

        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({ result: "Patched config." }),
          stderr: "",
        };
      }

      if (command === "git" && args[0] === "diff") {
        return {
          command: [command, ...args].join(" "),
          exitCode: 0,
          stdout: "diff --git a/config.php",
          stderr: "",
        };
      }

      return {
        command: [command, ...args].join(" "),
        exitCode: 0,
        stdout: " M config.php\n",
        stderr: "",
      };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: {
        type: "cursor",
        goal: "fix_issue",
        instances: 1,
      },
      issue,
      secrets: [],
    });

    expect(result.exitCode).toBe(0);
    expect(result.lastMessage).toBe("Patched config.");
    await expect(readFile(join(workspacePath, ".autohealer", "builder.last-message.md"), "utf8")).resolves.toBe(
      "Patched config.",
    );
  });

  it("runs cursor reviewer agents in read-only plan mode", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => {
      if (command === "agent") {
        expect(args).toEqual(["--print", "--trust", "--output-format", "json", "--mode", "plan"]);
        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              status: "approved",
              summary: "Looks good.",
              required_changes: [],
            }),
          }),
          stderr: "",
        };
      }

      return {
        command: [command, ...args].join(" "),
        exitCode: 0,
        stdout: "",
        stderr: "",
      };
    });
    const agentRunner = new AgentRunner(runnerMock);

    await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "reviewer",
      agent: {
        type: "cursor",
        goal: "review_patch",
        instances: 1,
      },
      issue,
      patchDiff: "diff --git a/src/users.ts",
      secrets: [],
    });

    expect(runnerMock).toHaveBeenCalledWith(
      "agent",
      ["--print", "--trust", "--output-format", "json", "--mode", "plan"],
      expect.objectContaining({
        input: expect.stringContaining("Autohealer Review Instructions"),
      }),
    );
  });

  it("runs opencode builder agents with json output", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = [], options = {}) => {
      if (command === "opencode") {
        expect(args).toEqual(["run", "--format", "json", "--dangerously-skip-permissions"]);
        expect(options.input).toContain("Autohealer");

        await mkdir(join(workspacePath, ".autohealer"), { recursive: true });
        await writeFile(
          join(workspacePath, ".autohealer", "builder.last-message.md"),
          "",
          "utf8",
        );

        return {
          command,
          exitCode: 0,
          stdout: '{"type":"text","part":{"text":"Fixed issue."}}\n',
          stderr: "",
        };
      }

      if (command === "git" && args[0] === "diff") {
        return { command: "git diff", exitCode: 0, stdout: "diff", stderr: "" };
      }

      return { command: "git status", exitCode: 0, stdout: " M file\n", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: { type: "opencode", goal: "fix_issue", instances: 1 },
      issue,
      secrets: [],
    });

    expect(result.lastMessage).toBe("Fixed issue.");
  });

  it("runs claude builder agents in bare headless mode", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = [], options = {}) => {
      if (command === "claude") {
        expect(options.cwd).toBe(workspacePath);
        expect(options.input).toContain("Autohealer");
        expect(args).toEqual([
          "--bare",
          "-p",
          "--output-format",
          "json",
          "--permission-mode",
          "acceptEdits",
          "--allowedTools",
          "Read,Edit,Glob,Grep,Write",
        ]);

        await mkdir(join(workspacePath, ".autohealer"), { recursive: true });
        await writeFile(
          join(workspacePath, ".autohealer", "builder.result.json"),
          JSON.stringify({
            status: "fixed",
            summary: "Patched issue.",
            notes: [],
          }),
          "utf8",
        );

        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({ result: "Patched issue." }),
          stderr: "",
        };
      }

      if (command === "git" && args[0] === "diff") {
        return { command: "git diff", exitCode: 0, stdout: "diff", stderr: "" };
      }

      return { command: "git status", exitCode: 0, stdout: " M file\n", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: { type: "claude", goal: "fix_issue", instances: 1 },
      issue,
      secrets: [],
    });

    expect(result.lastMessage).toBe("Patched issue.");
  });

  it("runs claude reviewer agents with json schema output", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => {
      if (command === "claude") {
        expect(args).toContain("--permission-mode");
        expect(args).toContain("dontAsk");
        expect(args).toContain("--json-schema");

        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({
            structured_output: {
              status: "approved",
              summary: "Looks good.",
              required_changes: [],
              notes: [],
            },
          }),
          stderr: "",
        };
      }

      return { command: "noop", exitCode: 0, stdout: "", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "reviewer",
      agent: { type: "claude", goal: "review_patch", instances: 1 },
      issue,
      patchDiff: "diff",
      secrets: [],
    });

    expect(result.lastMessage).toContain("approved");
    await expect(readFile(join(workspacePath, ".autohealer", "review.reviewer.result.json"), "utf8")).resolves.toContain(
      "approved",
    );
  });

  it("runs gemini reviewer agents in plan mode", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => {
      if (command === "gemini") {
        expect(args).toEqual([
          "--prompt",
          "",
          "--output-format",
          "json",
          "--skip-trust",
          "--approval-mode",
          "plan",
        ]);

        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({ response: "Approved." }),
          stderr: "",
        };
      }

      return { command: "noop", exitCode: 0, stdout: "", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "reviewer",
      agent: { type: "gemini", goal: "review_patch", instances: 1 },
      issue,
      patchDiff: "diff",
      secrets: [],
    });

    expect(result.lastMessage).toBe("Approved.");
  });

  it("runs copilot builder agents with a non-interactive prompt", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = [], options = {}) => {
      if (command === "copilot") {
        expect(options.cwd).toBe(workspacePath);
        expect(options.input).toContain("Autohealer");
        expect(args[0]).toBe("-p");
        expect(String(args[1])).toContain("Autohealer Agent Instructions");
        expect(args).toEqual([
          "-p",
          expect.stringContaining("Issue Summary"),
          "-s",
          "--no-ask-user",
          "--allow-tool=write,shell",
        ]);

        return {
          command,
          exitCode: 0,
          stdout: "Fixed via Copilot.",
          stderr: "",
        };
      }

      if (command === "git" && args[0] === "diff") {
        return { command: "git diff", exitCode: 0, stdout: "diff", stderr: "" };
      }

      return { command: "git status", exitCode: 0, stdout: " M file\n", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "builder",
      agent: { type: "copilot", goal: "fix_issue", instances: 1 },
      issue,
      secrets: [],
    });

    expect(result.lastMessage).toBe("Fixed via Copilot.");
  });

  it("runs copilot reviewer agents in non-interactive plan mode", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-agent-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => {
      if (command === "copilot") {
        expect(args).toEqual([
          "-p",
          expect.stringContaining("Autohealer Review Instructions"),
          "-s",
          "--no-ask-user",
          "--mode",
          "plan",
        ]);

        return {
          command,
          exitCode: 0,
          stdout: JSON.stringify({
            status: "approved",
            summary: "Looks good.",
            required_changes: [],
          }),
          stderr: "",
        };
      }

      return { command: "noop", exitCode: 0, stdout: "", stderr: "" };
    });
    const agentRunner = new AgentRunner(runnerMock);

    const result = await agentRunner.run({
      workspacePath,
      workflowName: "backend",
      agentName: "reviewer",
      agent: { type: "copilot", goal: "review_patch", instances: 1 },
      issue,
      patchDiff: "diff",
      secrets: [],
    });

    expect(result.lastMessage).toContain("approved");
  });
});
