import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ValidationRunner } from "../../src/validation/validation-runner.js";
import type { CommandRunner } from "../../src/utils/command.js";

describe("ValidationRunner", () => {
  it("runs validation commands sequentially and writes redacted logs", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-validation-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => ({
      command: [command, ...args].join(" "),
      exitCode: 0,
      stdout: `ok github-secret ${args.join(" ")}`,
      stderr: "",
    }));
    const runner = new ValidationRunner(runnerMock);

    const result = await runner.run({
      workspacePath,
      commands: ["npm test", "npm run lint"],
      secrets: ["github-secret"],
    });

    expect(result.ok).toBe(true);
    expect(result.results).toHaveLength(2);
    expect(runnerMock).toHaveBeenNthCalledWith(
      1,
      "npm",
      ["test"],
      expect.objectContaining({
        cwd: workspacePath,
      }),
    );
    await expect(readFile(result.results[0]!.stdoutLogPath, "utf8")).resolves.toContain("ok <redacted>");
  });

  it("stops on the first failed validation command", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-validation-"));
    const runnerMock: CommandRunner = vi.fn(async (command, args = []) => ({
      command: [command, ...args].join(" "),
      exitCode: command === "npm" && args[0] === "test" ? 1 : 0,
      stdout: "",
      stderr: "failed",
    }));
    const runner = new ValidationRunner(runnerMock);

    const result = await runner.run({
      workspacePath,
      commands: ["npm test", "npm run lint"],
    });

    expect(result.ok).toBe(false);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]?.command).toBe("npm test");
  });

  it("rejects shell metacharacters in validation commands", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-validation-"));
    const runnerMock: CommandRunner = vi.fn();
    const runner = new ValidationRunner(runnerMock);

    const result = await runner.run({
      workspacePath,
      commands: ["npm test && rm -rf /"],
    });

    expect(result.ok).toBe(false);
    expect(result.results[0]?.stderr).toContain("unsupported shell syntax");
    expect(runnerMock).not.toHaveBeenCalled();
  });
});
