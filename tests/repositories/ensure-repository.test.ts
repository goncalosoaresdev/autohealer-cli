import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { WorktreeManager } from "../../src/repositories/worktree-manager.js";
import type { CommandRunner } from "../../src/utils/command.js";

describe("WorktreeManager.ensureRepository", () => {
  it("fetches the base branch only once when creating multiple worktrees", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const calls: Array<{ command: string; args: string[] }> = [];
    const runner: CommandRunner = vi.fn(async (command, args = []) => {
      calls.push({ command, args });

      return {
        command: [command, ...args].join(" "),
        exitCode: args.includes("show-ref") ? 1 : 0,
        stdout: "",
        stderr: "",
      };
    });
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });
    const repo = await manager.ensureRepository({
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
    });

    await manager.createWorktree({
      workflowName: "backend",
      issueId: "123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      repoCachePath: repo.repoCachePath,
      agentName: "builder",
      instance: 1,
    });
    await manager.createWorktree({
      workflowName: "backend",
      issueId: "123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      repoCachePath: repo.repoCachePath,
      agentName: "builder",
      instance: 2,
    });

    const fetchCalls = calls.filter((call) => call.args.includes("fetch"));

    expect(fetchCalls).toHaveLength(1);
  });
});
