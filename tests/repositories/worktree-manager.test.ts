import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { WorktreeManager } from "../../src/repositories/worktree-manager.js";
import type { CommandRunner } from "../../src/utils/command.js";

function successfulRunner() {
  const calls: Array<{ command: string; args: string[] }> = [];
  const runner: CommandRunner = vi.fn(async (command, args = []) => {
    calls.push({ command, args });

    return {
      command: [command, ...args].join(" "),
      exitCode: 0,
      stdout: "",
      stderr: "",
    };
  });

  return { calls, runner };
}

function successfulRunnerWithMissingBranch() {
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

  return { calls, runner };
}

describe("WorktreeManager", () => {
  it("creates a cached bare clone, fetches the base branch, and adds an isolated worktree", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const { calls, runner } = successfulRunnerWithMissingBranch();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    const result = await manager.prepareWorktree({
      workflowName: "backend",
      issueId: "sentry-123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      agentName: "builder",
      instance: 1,
    });

    expect(result.repoCachePath).toBe(join(rootDir, "repos", "my-org__backend-api.git"));
    expect(result.workspacePath).toBe(join(rootDir, "workspaces", "backend", "sentry-123", "builder-1"));
    expect(result.branchName).toBe("autohealer/backend/sentry-123/builder-1");
    expect(calls).toEqual([
      {
        command: "git",
        args: ["clone", "--bare", "https://github.com/my-org/backend-api.git", result.repoCachePath],
      },
      {
        command: "git",
        args: [`--git-dir=${result.repoCachePath}`, "fetch", "--depth=1", "origin", "main:refs/remotes/origin/main"],
      },
      {
        command: "git",
        args: [
          `--git-dir=${result.repoCachePath}`,
          "show-ref",
          "--verify",
          "refs/heads/autohealer/backend/sentry-123/builder-1",
        ],
      },
      {
        command: "git",
        args: [
          `--git-dir=${result.repoCachePath}`,
          "worktree",
          "add",
          result.workspacePath,
          "-b",
          "autohealer/backend/sentry-123/builder-1",
          "origin/main",
        ],
      },
    ]);
  });

  it("deletes stale worktree branches before recreating them", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const { calls, runner } = successfulRunner();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    await manager.prepareWorktree({
      workflowName: "backend",
      issueId: "sentry-123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      agentName: "builder",
      instance: 1,
    });

    expect(calls).toContainEqual({
      command: "git",
      args: [
        `--git-dir=${join(rootDir, "repos", "my-org__backend-api.git")}`,
        "branch",
        "-D",
        "autohealer/backend/sentry-123/builder-1",
      ],
    });
  });

  it("removes stale registered worktrees before deleting their branches", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const workspacePath = join(rootDir, "workspaces", "backend", "sentry-123", "builder-1");
    await mkdir(workspacePath, { recursive: true });
    const { calls, runner } = successfulRunner();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    await manager.prepareWorktree({
      workflowName: "backend",
      issueId: "sentry-123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      agentName: "builder",
      instance: 1,
    });

    expect(calls).toContainEqual({
      command: "git",
      args: [
        `--git-dir=${join(rootDir, "repos", "my-org__backend-api.git")}`,
        "worktree",
        "remove",
        "--force",
        workspacePath,
      ],
    });
    expect(calls).toContainEqual({
      command: "git",
      args: [
        `--git-dir=${join(rootDir, "repos", "my-org__backend-api.git")}`,
        "branch",
        "-D",
        "autohealer/backend/sentry-123/builder-1",
      ],
    });
  });

  it("skips cloning when the cached bare repo already exists", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    await mkdir(join(rootDir, "repos", "my-org__backend-api.git"), { recursive: true });
    const { calls, runner } = successfulRunner();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    await manager.prepareWorktree({
      workflowName: "backend",
      issueId: "sentry-123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "develop",
      agentName: "reviewer",
      instance: 2,
    });

    expect(calls[0]).toEqual({
      command: "git",
      args: [
        `--git-dir=${join(rootDir, "repos", "my-org__backend-api.git")}`,
        "fetch",
        "--depth=1",
        "origin",
        "develop:refs/remotes/origin/develop",
      ],
    });
    expect(calls.some((call) => call.args.includes("clone"))).toBe(false);
  });

  it("uses a temporary GitHub auth header when a token is provided", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const { calls, runner } = successfulRunner();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });
    const encodedToken = Buffer.from("x-access-token:github-secret", "utf8").toString("base64");

    await manager.prepareWorktree({
      workflowName: "backend",
      issueId: "sentry-123",
      repoProvider: "github",
      repoName: "my-org/backend-api",
      baseBranch: "main",
      repoAuth: { provider: "github", token: "github-secret" },
      agentName: "builder",
      instance: 1,
    });

    expect(calls[0]?.args.slice(0, 2)).toEqual([
      "-c",
      `http.https://github.com/.extraheader=Authorization: Basic ${encodedToken}`,
    ]);
    expect(calls[1]?.args.slice(0, 2)).toEqual([
      "-c",
      `http.https://github.com/.extraheader=Authorization: Basic ${encodedToken}`,
    ]);
    expect(calls[2]?.args[0]).toMatch(/^--git-dir=/);
  });

  it("throws when git fails", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const runner: CommandRunner = vi.fn(async (command, args = []) => ({
      command: [command, ...args].join(" "),
      exitCode: 1,
      stdout: "",
      stderr: "fatal: nope",
    }));
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    await expect(
      manager.prepareWorktree({
        workflowName: "backend",
        issueId: "sentry-123",
        repoProvider: "github",
        repoName: "my-org/backend-api",
        baseBranch: "main",
        agentName: "builder",
        instance: 1,
      }),
    ).rejects.toThrow("Git command failed");
  });

  it("redacts GitHub token values from git errors", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const encodedToken = Buffer.from("x-access-token:github-secret", "utf8").toString("base64");
    const runner: CommandRunner = vi.fn(async (command, args = []) => ({
      command: [command, ...args].join(" "),
      exitCode: 1,
      stdout: "",
      stderr: `fatal: could not read token github-secret ${encodedToken}`,
    }));
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    let error: unknown;

    try {
      await manager.prepareWorktree({
        workflowName: "backend",
        issueId: "sentry-123",
        repoProvider: "github",
        repoName: "my-org/backend-api",
        baseBranch: "main",
        repoAuth: { provider: "github", token: "github-secret" },
        agentName: "builder",
        instance: 1,
      });
    } catch (caughtError) {
      error = caughtError;
    }

    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : "";
    expect(message).toContain("<redacted>");
    expect(message).not.toContain("github-secret");
    expect(message).not.toContain(encodedToken);
  });

  it("commits and pushes a new selected worktree branch with temporary GitHub auth", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const { calls, runner } = successfulRunner();
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });
    const encodedToken = Buffer.from("x-access-token:github-secret", "utf8").toString("base64");

    await manager.commitAndPush({
      workspacePath: "/tmp/workspace",
      branchName: "autohealer/backend/123/builder-1",
      repoAuth: { provider: "github", token: "github-secret" },
      message: "[autohealer] Fix sentry issue 123",
    });

    expect(calls).toEqual([
      {
        command: "git",
        args: ["add", "--all"],
      },
      {
        command: "git",
        args: ["reset", "--", ".autohealer"],
      },
      {
        command: "git",
        args: ["commit", "-m", "[autohealer] Fix sentry issue 123"],
      },
      {
        command: "git",
        args: [
          "-c",
          `http.https://github.com/.extraheader=Authorization: Basic ${encodedToken}`,
          "push",
          "origin",
          "HEAD:refs/heads/autohealer/backend/123/builder-1",
        ],
      },
    ]);
  });

  it("uses an explicit force-with-lease SHA when the remote branch already exists", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const calls: Array<{ command: string; args: string[] }> = [];
    const runner: CommandRunner = vi.fn(async (command, args: string[] = []) => {
      calls.push({ command, args });
      const isPlainPush = args.includes("push") && !args.some((arg) => arg.startsWith("--force-with-lease"));

      return {
        command: [command, ...args].join(" "),
        exitCode: isPlainPush ? 1 : 0,
        stdout: args.includes("ls-remote")
          ? "abc123\trefs/heads/autohealer/backend/123/builder-1\n"
          : "",
        stderr: isPlainPush ? "rejected" : "",
      };
    });
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });
    const encodedToken = Buffer.from("x-access-token:github-secret", "utf8").toString("base64");

    await manager.commitAndPush({
      workspacePath: "/tmp/workspace",
      branchName: "autohealer/backend/123/builder-1",
      repoAuth: { provider: "github", token: "github-secret" },
      message: "[autohealer] Fix sentry issue 123",
    });

    expect(calls.at(-1)).toEqual({
      command: "git",
      args: [
        "-c",
        `http.https://github.com/.extraheader=Authorization: Basic ${encodedToken}`,
        "push",
        "--force-with-lease=refs/heads/autohealer/backend/123/builder-1:abc123",
        "origin",
        "HEAD:refs/heads/autohealer/backend/123/builder-1",
      ],
    });
  });

  it("lists registered worktrees from cached bare repositories", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const repoCachePath = join(rootDir, "repos", "my-org__backend-api.git");
    const workspacePath = join(rootDir, "workspaces", "backend", "sentry-123", "builder-1");
    await mkdir(repoCachePath, { recursive: true });
    const runner: CommandRunner = vi.fn(async (_command, args = []) => {
      if (args.includes("worktree") && args.includes("list")) {
        return {
          command: "git worktree list --porcelain",
          exitCode: 0,
          stdout: [
            `worktree ${repoCachePath}`,
            "HEAD abc123",
            "bare",
            "",
            `worktree ${workspacePath}`,
            "HEAD def456",
            "branch refs/heads/autohealer/backend/sentry-123/builder-1",
            "",
          ].join("\n"),
          stderr: "",
        };
      }

      return {
        command: "git",
        exitCode: 0,
        stdout: "",
        stderr: "",
      };
    });
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    const worktrees = await manager.listRegisteredWorktrees();

    expect(worktrees).toEqual([
      {
        repoCachePath,
        workspacePath,
        branchName: "autohealer/backend/sentry-123/builder-1",
      },
    ]);
  });

  it("cleans worktrees for a workflow and issue", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const repoCachePath = join(rootDir, "repos", "my-org__backend-api.git");
    const workspacePath = join(rootDir, "workspaces", "backend", "sentry-123", "builder-1");
    const otherWorkspacePath = join(rootDir, "workspaces", "backend", "other-issue", "builder-1");
    await mkdir(repoCachePath, { recursive: true });
    const { calls, runner } = successfulRunner();
    const listRunner: CommandRunner = vi.fn(async (_command, args = []) => {
      if (args.includes("worktree") && args.includes("list")) {
        return {
          command: "git worktree list --porcelain",
          exitCode: 0,
          stdout: [
            `worktree ${workspacePath}`,
            "HEAD def456",
            "branch refs/heads/autohealer/backend/sentry-123/builder-1",
            "",
            `worktree ${otherWorkspacePath}`,
            "HEAD fedcba",
            "branch refs/heads/autohealer/backend/other-issue/builder-1",
            "",
          ].join("\n"),
          stderr: "",
        };
      }

      return runner(_command, args);
    });
    const manager = new WorktreeManager({ rootDir, commandRunner: listRunner });

    const result = await manager.cleanWorkspaces({
      workflowName: "backend",
      issueId: "sentry-123",
    });

    expect(result.removedWorkspaces).toEqual([workspacePath]);
    expect(result.removedBranches).toEqual(["autohealer/backend/sentry-123/builder-1"]);
    expect(calls).toContainEqual({
      command: "git",
      args: [`--git-dir=${repoCachePath}`, "worktree", "remove", "--force", workspacePath],
    });
    expect(calls).toContainEqual({
      command: "git",
      args: [
        `--git-dir=${repoCachePath}`,
        "branch",
        "-D",
        "autohealer/backend/sentry-123/builder-1",
      ],
    });
    expect(calls.some((call) => call.args.includes(otherWorkspacePath))).toBe(false);
  });

  it("reports dry-run cleanup targets without running git remove", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const repoCachePath = join(rootDir, "repos", "my-org__backend-api.git");
    const workspacePath = join(rootDir, "workspaces", "backend", "sentry-123", "builder-1");
    await mkdir(repoCachePath, { recursive: true });
    const { calls, runner } = successfulRunner();
    const listRunner: CommandRunner = vi.fn(async (_command, args = []) => {
      if (args.includes("worktree") && args.includes("list")) {
        return {
          command: "git worktree list --porcelain",
          exitCode: 0,
          stdout: [
            `worktree ${workspacePath}`,
            "HEAD def456",
            "branch refs/heads/autohealer/backend/sentry-123/builder-1",
            "",
          ].join("\n"),
          stderr: "",
        };
      }

      return runner(_command, args);
    });
    const manager = new WorktreeManager({ rootDir, commandRunner: listRunner });

    const result = await manager.cleanWorkspaces({
      workflowName: "backend",
      dryRun: true,
      includeRepos: true,
    });

    expect(result.removedWorkspaces).toEqual([workspacePath]);
    expect(result.removedRepos).toEqual([repoCachePath]);
    expect(calls.some((call) => call.args.includes("remove"))).toBe(false);
  });

  it("redacts GitHub token values from ls-remote errors", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "autohealer-worktrees-"));
    const encodedToken = Buffer.from("x-access-token:github-secret", "utf8").toString("base64");
    const runner: CommandRunner = vi.fn(async (command, args = []) => ({
      command: [command, ...args].join(" "),
      exitCode: args.includes("ls-remote") || args.includes("push") ? 1 : 0,
      stdout: "",
      stderr: `fatal: token github-secret ${encodedToken}`,
    }));
    const manager = new WorktreeManager({ rootDir, commandRunner: runner });

    let error: unknown;

    try {
      await manager.commitAndPush({
        workspacePath: "/tmp/workspace",
        branchName: "autohealer/backend/123/builder-1",
        repoAuth: { provider: "github", token: "github-secret" },
        message: "[autohealer] Fix sentry issue 123",
      });
    } catch (caughtError) {
      error = caughtError;
    }

    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : "";
    expect(message).toContain("<redacted>");
    expect(message).not.toContain("github-secret");
    expect(message).not.toContain(encodedToken);
  });
});
