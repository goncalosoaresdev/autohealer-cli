import type { Command } from "commander";
import { executeWorkflowRun, defaultWorkDir } from "./execute-workflow-run.js";
import { failure, info } from "../utils/logger.js";

type RunOptions = {
  config: string;
  issue?: string;
  skipReview?: boolean;
  force?: boolean;
  dryRun?: boolean;
  workDir?: string;
};

export function registerRunCommand(program: Command): void {
  program
    .command("run")
    .description("Run one configured workflow for a specific issue.")
    .argument("<workflow>", "Workflow name from autohealer.yml.")
    .requiredOption("--issue <id>", "Issue id or URL (Sentry issue, Discord forum thread).")
    .option("-c, --config <path>", "Path to config file.", "autohealer.yml")
    .option("--skip-review", "Skip reviewer agents for this run.")
    .option("--force", "Start a run even if another run is in progress for this issue.")
    .option("--dry-run", "Validate preflight and show the planned run without side effects.")
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .action(async (workflowName: string, options: RunOptions) => {
      if (!options.issue) {
        failure("Missing required issue id.");
        info("Usage: autohealer run <workflow> --issue <id-or-url>");
        process.exitCode = 1;
        return;
      }

      process.exitCode = await executeWorkflowRun({
        workflowName,
        issueReference: options.issue,
        configPath: options.config,
        skipReview: options.skipReview,
        force: options.force,
        dryRun: options.dryRun,
        workDir: options.workDir,
      });
    });
}
