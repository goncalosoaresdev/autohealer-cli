import type { Command } from "commander";
import { loadConfig } from "../config/load-config.js";
import { resolveWatchOptions } from "../config/resolve-watch-options.js";
import { resolveWorkflow } from "../config/resolve-workflow.js";
import {
  issueProviderSupportsWatchQuery,
  listWatchCandidates,
  watchStatusMessage,
} from "../providers/index.js";
import {
  MissingRepoCredentialError,
  repoCredentialEnvHint,
  requireRepoCredentials,
} from "../repositories/index.js";
import { RunStore, resolveStateDatabasePath } from "../state/run-store.js";
import {
  ensureLocalOrCloudSession,
  NotAuthenticatedError,
  NotEntitledError,
} from "../auth/index.js";
import { failure, info, success } from "../utils/logger.js";
import { defaultWorkDir, executeWorkflowRun } from "./execute-workflow-run.js";

type WatchOptions = {
  config: string;
  interval?: string;
  once?: boolean;
  limit?: string;
  query?: string;
  skipReview?: boolean;
  workDir?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function pollWorkflowIssues(input: {
  workflowName: string;
  configPath: string;
  watchOptions: ReturnType<typeof resolveWatchOptions>;
  skipReview?: boolean;
  workDir: string;
}): Promise<void> {
  const config = await loadConfig(input.configPath);
  const resolvedWorkflow = resolveWorkflow(config, input.workflowName);

  if (!resolvedWorkflow.ok) {
    failure(`Unknown workflow "${input.workflowName}".`);
    info("");
    info("Available workflows:");
    for (const availableWorkflow of resolvedWorkflow.availableWorkflows) {
      info(`  - ${availableWorkflow}`);
    }
    throw new Error(`Unknown workflow "${input.workflowName}".`);
  }

  const workflow = resolvedWorkflow.workflow;

  try {
    requireRepoCredentials(workflow.repo, config.defaults);
  } catch (error) {
    if (error instanceof MissingRepoCredentialError) {
      failure(`${error.message} (workflow "${input.workflowName}")`);
      info(repoCredentialEnvHint(workflow.repo.provider));
      throw error;
    }

    throw error;
  }

  const runStore = RunStore.open(resolveStateDatabasePath(input.workDir));

  try {
    info(watchStatusMessage(workflow.issue, input.watchOptions));

    const issues = await listWatchCandidates({
      workflow,
      defaults: config.defaults,
      watchOptions: input.watchOptions,
    });

    if (issues.length === 0) {
      info("No matching issues.");
      return;
    }

    info(`Found ${issues.length} issue(s).`);

    for (const issue of issues) {
      const claim = runStore.claimIssueForWatch({
        workflowName: input.workflowName,
        issueProvider: workflow.issue.provider,
        issueId: issue.id,
        repoName: workflow.repo.name,
        inProgressStaleMinutes: input.watchOptions.inProgressStaleMinutes,
      });

      if (!claim.claimed) {
        if (claim.reason === "existing_pull_request") {
          info(`Skipping issue ${issue.id}: pull request already exists (${claim.detail}).`);
        } else {
          info(`Skipping issue ${issue.id}: run in progress (${claim.detail}).`);
        }
        continue;
      }

      info("");
      info(`Starting run for issue ${issue.id}: ${issue.title}`);
      if (issue.url) {
        info(`URL: ${issue.url}`);
      }

      const exitCode = await executeWorkflowRun({
        workflowName: input.workflowName,
        issueReference: issue.id,
        configPath: input.configPath,
        skipReview: input.skipReview,
        workDir: input.workDir,
        runId: claim.runId,
      });

      if (exitCode === 0) {
        success(`Finished issue ${issue.id}.`);
      } else {
        failure(`Run failed for issue ${issue.id} (exit ${exitCode}).`);
      }
    }
  } finally {
    runStore.close();
  }
}

export function registerWatchCommand(program: Command): void {
  program
    .command("watch")
    .description("Poll the workflow issue source and run for each new matching issue.")
    .argument("<workflow>", "Workflow name from autohealer.yml.")
    .option("-c, --config <path>", "Path to config file.", "autohealer.yml")
    .option("--interval <seconds>", "Seconds between polls (overrides issue.watch.interval_seconds).")
    .option("--once", "Run one poll cycle and exit.")
    .option("--limit <count>", "Maximum issues per poll (overrides issue.watch.limit).")
    .option(
      "--query <filter>",
      "Extra watch filter (Sentry search, GitHub issue search qualifiers, or Jira JQL).",
    )
    .option("--skip-review", "Skip reviewer agents for watched runs.")
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .action(async (workflowName: string, options: WatchOptions) => {
      const config = await loadConfig(options.config);
      const resolvedWorkflow = resolveWorkflow(config, workflowName);

      if (!resolvedWorkflow.ok) {
        failure(`Unknown workflow "${workflowName}".`);
        info("");
        info("Available workflows:");
        for (const availableWorkflow of resolvedWorkflow.availableWorkflows) {
          info(`  - ${availableWorkflow}`);
        }
        process.exitCode = 1;
        return;
      }

      const workflow = resolvedWorkflow.workflow;

      if (!workflow.issue.watch) {
        failure(`Workflow "${workflowName}" has no issue.watch configuration.`);
        info("Add issue.watch to autohealer.yml or run a single issue with autohealer run.");
        process.exitCode = 1;
        return;
      }

      if (!issueProviderSupportsWatchQuery(workflow.issue.provider) && options.query) {
        failure(`--query is not supported for ${workflow.issue.provider} workflows.`);
        process.exitCode = 1;
        return;
      }

      const watchOptions = resolveWatchOptions(workflow.issue, options);
      const workDir = options.workDir ?? defaultWorkDir();

      try {
        await ensureLocalOrCloudSession(workDir);
      } catch (error) {
        if (error instanceof NotAuthenticatedError || error instanceof NotEntitledError) {
          failure(error.message);
          process.exitCode = 1;
          return;
        }

        throw error;
      }

      let stopping = false;

      const handleStop = () => {
        if (stopping) {
          info("Force stopping.");
          process.exit(1);
        }

        stopping = true;
        info("Stopping watch after the current poll cycle...");
      };

      process.on("SIGINT", handleStop);
      process.on("SIGTERM", handleStop);

      info(`Watching workflow "${workflowName}" every ${watchOptions.intervalSeconds}s.`);
      info("Press Ctrl+C to stop.");
      info("");

      try {
        do {
          try {
            await pollWorkflowIssues({
              workflowName,
              configPath: options.config,
              watchOptions,
              skipReview: options.skipReview,
              workDir,
            });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failure(`Watch poll failed: ${message}`);
            process.exitCode = 1;

            if (options.once) {
              return;
            }
          }

          if (options.once || stopping) {
            break;
          }

          info("");
          info(`Sleeping ${watchOptions.intervalSeconds}s until the next poll...`);
          await sleep(watchOptions.intervalSeconds * 1000);
        } while (!stopping);

        if (!stopping) {
          info("Watch stopped.");
        }
      } finally {
        process.off("SIGINT", handleStop);
        process.off("SIGTERM", handleStop);
      }
    });
}
