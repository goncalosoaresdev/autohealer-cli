import { access, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { buildGitAuthArgs, gitAuthSecretValues } from "./git-auth.js";
import { parseRepository, repositoryCacheName, repositoryCloneUrl } from "./repository.js";
import type { RepoGitAuth, RepoProvider } from "./types.js";
import { runCommand, type CommandRunner } from "../utils/command.js";
import { redactSecrets } from "../utils/redact.js";

export type WorktreeManagerOptions = {
  rootDir: string;
  commandRunner?: CommandRunner;
};

export type EnsureRepositoryInput = {
  repoProvider: RepoProvider;
  repoName: string;
  baseBranch?: string;
  repoAuth?: RepoGitAuth;
};

export type EnsuredRepository = {
  repoCachePath: string;
  baseBranch: string;
};

export type PrepareWorktreeInput = {
  workflowName: string;
  issueId: string;
  repoProvider: RepoProvider;
  repoName: string;
  baseBranch?: string;
  repoAuth?: RepoGitAuth;
  agentName: string;
  instance: number;
};

export type CreateWorktreeInput = PrepareWorktreeInput & {
  repoCachePath: string;
};

export type PreparedWorktree = {
  repoCachePath: string;
  workspacePath: string;
  branchName: string;
  baseBranch: string;
};

export type CommitAndPushInput = {
  workspacePath: string;
  branchName: string;
  repoAuth: RepoGitAuth;
  message: string;
};

export type RegisteredWorktree = {
  repoCachePath: string;
  workspacePath: string;
  branchName?: string;
};

export type CleanWorkspacesInput = {
  workflowName?: string;
  issueId?: string;
  dryRun?: boolean;
  includeRepos?: boolean;
};

export type CleanWorkspacesResult = {
  removedWorkspaces: string[];
  removedBranches: string[];
  removedRepos: string[];
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function sanitizePathPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-");
}

function sanitizeBranchPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._/-]+/g, "-");
}

function normalizeIssueId(issueId: string): string {
  return sanitizeBranchPart(issueId).replace(/^\/+|\/+$/g, "");
}

export function planWorktreeLayout(input: {
  rootDir: string;
  workflowName: string;
  issueId: string;
  agentName: string;
  instance: number;
}): { workspacePath: string; branchName: string } {
  const workspacePath = join(
    input.rootDir,
    "workspaces",
    sanitizePathPart(input.workflowName),
    sanitizePathPart(input.issueId),
    `${sanitizePathPart(input.agentName)}-${input.instance}`,
  );
  const branchName = [
    "autohealer",
    sanitizeBranchPart(input.workflowName),
    normalizeIssueId(input.issueId),
    `${sanitizeBranchPart(input.agentName)}-${input.instance}`,
  ].join("/");

  return {
    workspacePath,
    branchName,
  };
}

export class WorktreeManager {
  private readonly rootDir: string;
  private readonly commandRunner: CommandRunner;

  constructor(options: WorktreeManagerOptions) {
    this.rootDir = options.rootDir;
    this.commandRunner = options.commandRunner ?? runCommand;
  }

  async ensureRepository(input: EnsureRepositoryInput): Promise<EnsuredRepository> {
    const repo = parseRepository(input.repoProvider, input.repoName);
    const repoCachePath = join(this.rootDir, "repos", repositoryCacheName(repo));
    const baseBranch = input.baseBranch ?? "main";

    await mkdir(join(this.rootDir, "repos"), { recursive: true });
    await mkdir(join(this.rootDir, "workspaces"), { recursive: true });
    await this.ensureBareClone(repoCachePath, repositoryCloneUrl(repo), input.repoAuth);
    await this.fetchBaseBranch(repoCachePath, baseBranch, input.repoAuth);

    return {
      repoCachePath,
      baseBranch,
    };
  }

  async createWorktree(input: CreateWorktreeInput): Promise<PreparedWorktree> {
    const baseBranch = input.baseBranch ?? "main";
    const { workspacePath, branchName } = planWorktreeLayout({
      rootDir: this.rootDir,
      workflowName: input.workflowName,
      issueId: input.issueId,
      agentName: input.agentName,
      instance: input.instance,
    });

    if (await exists(workspacePath)) {
      await this.removeWorktreeIfExists(input.repoCachePath, workspacePath);
    }

    await this.removeBranchIfExists(input.repoCachePath, branchName);

    await this.runGit([
      `--git-dir=${input.repoCachePath}`,
      "worktree",
      "add",
      workspacePath,
      "-b",
      branchName,
      `origin/${baseBranch}`,
    ]);

    return {
      repoCachePath: input.repoCachePath,
      workspacePath,
      branchName,
      baseBranch,
    };
  }

  async prepareWorktree(input: PrepareWorktreeInput): Promise<PreparedWorktree> {
    const { repoCachePath, baseBranch } = await this.ensureRepository({
      repoProvider: input.repoProvider,
      repoName: input.repoName,
      baseBranch: input.baseBranch,
      repoAuth: input.repoAuth,
    });

    return this.createWorktree({
      ...input,
      repoCachePath,
      baseBranch,
    });
  }

  async listRegisteredWorktrees(): Promise<RegisteredWorktree[]> {
    const reposDir = join(this.rootDir, "repos");

    if (!(await exists(reposDir))) {
      return [];
    }

    const entries = await readdir(reposDir, { withFileTypes: true });
    const worktrees: RegisteredWorktree[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const repoCachePath = join(reposDir, entry.name);
      const result = await this.commandRunner("git", [`--git-dir=${repoCachePath}`, "worktree", "list", "--porcelain"]);

      if (result.exitCode !== 0) {
        continue;
      }

      worktrees.push(...parseRegisteredWorktrees(result.stdout, repoCachePath));
    }

    return worktrees;
  }

  filterRegisteredWorktrees(
    worktrees: RegisteredWorktree[],
    input: { workflowName?: string; issueId?: string },
  ): RegisteredWorktree[] {
    return worktrees.filter((worktree) => matchesWorkspaceFilter(worktree.workspacePath, input));
  }

  async cleanWorkspaces(input: CleanWorkspacesInput = {}): Promise<CleanWorkspacesResult> {
    const allWorktrees = await this.listRegisteredWorktrees();
    const targets = this.filterRegisteredWorktrees(allWorktrees, {
      workflowName: input.workflowName,
      issueId: input.issueId,
    });
    const result: CleanWorkspacesResult = {
      removedWorkspaces: [],
      removedBranches: [],
      removedRepos: [],
    };

    for (const worktree of targets) {
      if (input.dryRun) {
        result.removedWorkspaces.push(worktree.workspacePath);
        if (worktree.branchName) {
          result.removedBranches.push(worktree.branchName);
        }
        continue;
      }

      await this.removeWorktreeIfExists(worktree.repoCachePath, worktree.workspacePath);
      result.removedWorkspaces.push(worktree.workspacePath);

      if (worktree.branchName) {
        await this.removeBranchIfExists(worktree.repoCachePath, worktree.branchName);
        result.removedBranches.push(worktree.branchName);
      }
    }

    if (!input.dryRun) {
      await this.pruneRepositoryWorktrees();
      await this.removeEmptyWorkspaceDirectories({
        workflowName: input.workflowName,
        issueId: input.issueId,
      });
    }

    if (input.includeRepos) {
      const reposDir = join(this.rootDir, "repos");

      if (await exists(reposDir)) {
        const entries = await readdir(reposDir, { withFileTypes: true });

        for (const entry of entries) {
          if (!entry.isDirectory()) {
            continue;
          }

          const repoCachePath = join(reposDir, entry.name);

          if (input.dryRun) {
            result.removedRepos.push(repoCachePath);
            continue;
          }

          await rm(repoCachePath, { recursive: true, force: true });
          result.removedRepos.push(repoCachePath);
        }
      }
    }

    return result;
  }

  async commitAndPush(input: CommitAndPushInput): Promise<void> {
    await this.runGit(["add", "--all"], undefined, input.workspacePath);
    await this.runGit(["reset", "--", ".autohealer"], undefined, input.workspacePath);
    await this.runGit(["commit", "-m", input.message], undefined, input.workspacePath);

    const pushArgs = [...this.authArgs(input.repoAuth), "push", "origin", `HEAD:refs/heads/${input.branchName}`];

    try {
      await this.runGit(pushArgs, input.repoAuth, input.workspacePath);
      return;
    } catch {
      // Branch may already exist from a previous run; use force-with-lease when possible.
    }

    const remoteSha = await this.remoteBranchSha(input.workspacePath, input.branchName, input.repoAuth);

    if (remoteSha) {
      await this.runGit(
        [
          ...this.authArgs(input.repoAuth),
          "push",
          `--force-with-lease=refs/heads/${input.branchName}:${remoteSha}`,
          "origin",
          `HEAD:refs/heads/${input.branchName}`,
        ],
        input.repoAuth,
        input.workspacePath,
      );
      return;
    }

    await this.runGit(pushArgs, input.repoAuth, input.workspacePath);
  }

  private async remoteBranchSha(
    workspacePath: string,
    branchName: string,
    repoAuth: RepoGitAuth,
  ): Promise<string | undefined> {
    const result = await this.commandRunner(
      "git",
      [
        ...this.authArgs(repoAuth),
        "ls-remote",
        "origin",
        `refs/heads/${branchName}`,
      ],
      {
        cwd: workspacePath,
      },
    );

    if (result.exitCode !== 0) {
      const allSecrets = this.secretValues(repoAuth);
      const command = redactSecrets(result.command, allSecrets);
      const detail = redactSecrets(result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`, allSecrets);
      throw new Error(`Git command failed: ${command}\n${detail}`);
    }

    const [sha] = result.stdout.trim().split(/\s+/);

    return sha || undefined;
  }

  private async pruneRepositoryWorktrees(): Promise<void> {
    const reposDir = join(this.rootDir, "repos");

    if (!(await exists(reposDir))) {
      return;
    }

    const entries = await readdir(reposDir, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      await this.runGit([`--git-dir=${join(reposDir, entry.name)}`, "worktree", "prune"]);
    }
  }

  private async removeEmptyWorkspaceDirectories(input: {
    workflowName?: string;
    issueId?: string;
  }): Promise<void> {
    const workspacesRoot = join(this.rootDir, "workspaces");

    if (!(await exists(workspacesRoot))) {
      return;
    }

    const workflowNames = input.workflowName
      ? [sanitizePathPart(input.workflowName)]
      : (await readdir(workspacesRoot, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name);

    for (const workflowName of workflowNames) {
      const workflowDir = join(workspacesRoot, workflowName);

      if (!(await exists(workflowDir))) {
        continue;
      }

      const issueNames = input.issueId
        ? [sanitizePathPart(input.issueId)]
        : (await readdir(workflowDir, { withFileTypes: true }))
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);

      for (const issueName of issueNames) {
        const issueDir = join(workflowDir, issueName);

        if (!(await exists(issueDir))) {
          continue;
        }

        const agentDirs = (await readdir(issueDir, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => join(issueDir, entry.name));

        for (const agentDir of agentDirs) {
          if (await isEmptyDirectory(agentDir)) {
            await rm(agentDir, { recursive: true, force: true });
          }
        }

        if (await isEmptyDirectory(issueDir)) {
          await rm(issueDir, { recursive: true, force: true });
        }
      }

      if (await isEmptyDirectory(workflowDir)) {
        await rm(workflowDir, { recursive: true, force: true });
      }
    }

    if (await isEmptyDirectory(workspacesRoot)) {
      await rm(workspacesRoot, { recursive: true, force: true });
    }
  }

  private async removeWorktreeIfExists(repoCachePath: string, workspacePath: string): Promise<void> {
    const result = await this.commandRunner("git", [
      `--git-dir=${repoCachePath}`,
      "worktree",
      "remove",
      "--force",
      workspacePath,
    ]);

    if (result.exitCode === 0) {
      return;
    }

    await rm(workspacePath, {
      recursive: true,
      force: true,
    });
    await this.runGit([`--git-dir=${repoCachePath}`, "worktree", "prune"]);
  }

  private async ensureBareClone(repoCachePath: string, cloneUrl: string, repoAuth?: RepoGitAuth): Promise<void> {
    if (await exists(repoCachePath)) {
      return;
    }

    await this.runGit([...this.authArgs(repoAuth), "clone", "--bare", cloneUrl, repoCachePath], repoAuth);
  }

  private async fetchBaseBranch(repoCachePath: string, baseBranch: string, repoAuth?: RepoGitAuth): Promise<void> {
    await this.runGit(
      [
        ...this.authArgs(repoAuth),
        `--git-dir=${repoCachePath}`,
        "fetch",
        "--depth=1",
        "origin",
        `${baseBranch}:refs/remotes/origin/${baseBranch}`,
      ],
      repoAuth,
    );
  }

  private async removeBranchIfExists(repoCachePath: string, branchName: string): Promise<void> {
    const result = await this.commandRunner("git", [`--git-dir=${repoCachePath}`, "show-ref", "--verify", `refs/heads/${branchName}`]);

    if (result.exitCode !== 0) {
      return;
    }

    await this.runGit([`--git-dir=${repoCachePath}`, "branch", "-D", branchName]);
  }

  private authArgs(repoAuth?: RepoGitAuth): string[] {
    return buildGitAuthArgs(repoAuth);
  }

  private async runGit(args: string[], repoAuth?: RepoGitAuth, cwd?: string): Promise<void> {
    const result = await this.commandRunner("git", args, {
      cwd,
    });

    if (result.exitCode !== 0) {
      const allSecrets = this.secretValues(repoAuth);
      const command = redactSecrets(result.command, allSecrets);
      const detail = redactSecrets(result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`, allSecrets);

      throw new Error(`Git command failed: ${command}\n${detail}`);
    }
  }

  private secretValues(repoAuth?: RepoGitAuth): string[] {
    return gitAuthSecretValues(repoAuth);
  }
}

function parseRegisteredWorktrees(output: string, repoCachePath: string): RegisteredWorktree[] {
  const worktrees: RegisteredWorktree[] = [];
  let workspacePath: string | undefined;
  let branchName: string | undefined;
  let isBare = false;

  const flush = () => {
    if (!workspacePath || workspacePath === repoCachePath || isBare) {
      workspacePath = undefined;
      branchName = undefined;
      isBare = false;
      return;
    }

    worktrees.push({
      repoCachePath,
      workspacePath,
      branchName,
    });
    workspacePath = undefined;
    branchName = undefined;
    isBare = false;
  };

  for (const line of output.split("\n")) {
    if (line.length === 0) {
      flush();
      continue;
    }

    if (line.startsWith("worktree ")) {
      flush();
      workspacePath = line.slice("worktree ".length);
      continue;
    }

    if (line === "bare") {
      isBare = true;
      continue;
    }

    if (line.startsWith("branch ")) {
      branchName = line.slice("branch ".length).replace(/^refs\/heads\//, "");
    }
  }

  flush();

  return worktrees;
}

function matchesWorkspaceFilter(
  workspacePath: string,
  input: { workflowName?: string; issueId?: string },
): boolean {
  const normalizedPath = workspacePath.replace(/\\/g, "/");
  const workspacesIndex = normalizedPath.indexOf("/workspaces/");

  if (workspacesIndex === -1) {
    return input.workflowName === undefined && input.issueId === undefined;
  }

  const relative = normalizedPath.slice(workspacesIndex + "/workspaces/".length);
  const [workflowSegment, issueSegment] = relative.split("/");

  if (input.workflowName !== undefined && workflowSegment !== sanitizePathPart(input.workflowName)) {
    return false;
  }

  if (input.issueId !== undefined && issueSegment !== sanitizePathPart(input.issueId)) {
    return false;
  }

  return true;
}

async function isEmptyDirectory(path: string): Promise<boolean> {
  const entries = await readdir(path);

  return entries.length === 0;
}
