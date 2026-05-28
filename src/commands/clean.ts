import type { Command } from "commander";
import { defaultWorkDir } from "./execute-workflow-run.js";
import { WorktreeManager } from "../repositories/worktree-manager.js";
import { failure, info, success } from "../utils/logger.js";

type CleanOptions = {
  issue?: string;
  repos?: boolean;
  dryRun?: boolean;
  workDir?: string;
};

export function registerCleanCommand(program: Command): void {
  program
    .command("clean")
    .description("Remove local Autohealer git worktrees and workspace directories.")
    .argument("[workflow]", "Optional workflow name to limit cleanup.")
    .option("--issue <id>", "Limit cleanup to one issue id.")
    .option("--repos", "Also delete cached bare repository clones.")
    .option("--dry-run", "Show what would be removed without deleting anything.")
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .action(async (workflowName: string | undefined, options: CleanOptions) => {
      if (options.issue && !workflowName) {
        failure("--issue requires a workflow name.");
        info("Usage: autohealer clean <workflow> --issue <id>");
        process.exitCode = 1;
        return;
      }

      const manager = new WorktreeManager({
        rootDir: options.workDir ?? defaultWorkDir(),
      });

      const scope =
        workflowName === undefined
          ? "all workflows"
          : options.issue
            ? `workflow "${workflowName}" issue ${options.issue}`
            : `workflow "${workflowName}"`;

      if (options.dryRun) {
        info(`Dry run: would clean ${scope}.`);
      } else {
        info(`Cleaning ${scope}...`);
      }

      const result = await manager.cleanWorkspaces({
        workflowName,
        issueId: options.issue,
        dryRun: options.dryRun,
        includeRepos: options.repos,
      });

      if (result.removedWorkspaces.length === 0 && result.removedRepos.length === 0) {
        info("No matching workspaces found.");
        return;
      }

      for (const workspacePath of result.removedWorkspaces) {
        if (options.dryRun) {
          info(`  workspace: ${workspacePath}`);
        } else {
          success(`Removed workspace: ${workspacePath}`);
        }
      }

      const uniqueBranches = [...new Set(result.removedBranches)];

      for (const branchName of uniqueBranches) {
        if (options.dryRun) {
          info(`  branch: ${branchName}`);
        } else {
          success(`Removed branch: ${branchName}`);
        }
      }

      for (const repoCachePath of result.removedRepos) {
        if (options.dryRun) {
          info(`  repo cache: ${repoCachePath}`);
        } else {
          success(`Removed repo cache: ${repoCachePath}`);
        }
      }

      if (options.dryRun) {
        info(
          `Would remove ${result.removedWorkspaces.length} workspace(s), ${uniqueBranches.length} branch(es), and ${result.removedRepos.length} repo cache(s).`,
        );
      }
    });
}
