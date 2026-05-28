import { join } from "node:path";
import type { AutohealerConfig, WorkflowConfig } from "../config/schema.js";
import { resolveBuilderOptions } from "../config/resolve-builder-options.js";
import { resolveMaxReviewCycles } from "../config/resolve-max-review-cycles.js";
import { resolveTimeouts } from "../config/resolve-timeouts.js";
import type { Issue } from "../core/issue.js";
import { listNotificationChannelDefinitions } from "../notifications/index.js";
import { issueFollowUpSideEffectLabel } from "../providers/issue-follow-up-label.js";
import { createIssueRunFollowUp } from "../providers/index.js";
import { resolveBaseBranch } from "../repositories/index.js";
import { parseRepository, repositoryCacheName } from "../repositories/repository.js";
import type { ResolvedRepoCredentials } from "../repositories/types.js";
import { planWorktreeLayout } from "../repositories/worktree-manager.js";
import type { RunStore } from "../state/run-store.js";
import { failure, info, success } from "../utils/logger.js";
import type { ExecuteWorkflowRunInput } from "./run-helpers.js";

export type DryRunBlocker =
  | { blocked: false }
  | { blocked: true; reason: "existing_pull_request" | "run_in_progress"; detail: string };

export function checkDryRunBlocker(input: {
  runStore: RunStore;
  workflowName: string;
  issue: Issue;
  repoName: string;
  inProgressStaleMinutes: number;
  force?: boolean;
}): DryRunBlocker {
  const skip = input.runStore.shouldSkipIssueForWatch({
    workflowName: input.workflowName,
    issueId: input.issue.id,
    repoName: input.repoName,
    inProgressStaleMinutes: input.inProgressStaleMinutes,
  });

  if (!skip.skip) {
    return { blocked: false };
  }

  if (skip.reason === "existing_pull_request") {
    return {
      blocked: true,
      reason: "existing_pull_request",
      detail: skip.detail,
    };
  }

  if (input.force) {
    return { blocked: false };
  }

  return {
    blocked: true,
    reason: "run_in_progress",
    detail: skip.detail,
  };
}

export type DryRunPlan = {
  workflowName: string;
  issue: Issue;
  repoName: string;
  repoProvider: WorkflowConfig["repo"]["provider"];
  baseBranch: string;
  baseBranchLabel: string;
  repoCachePath: string;
  builderStrategy: string;
  maxConcurrentAgents?: number;
  agentTimeoutSeconds: number;
  validationTimeoutSeconds: number;
  maxReviewCycles: number;
  skipReview: boolean;
  validationCommands: string[];
  builders: Array<{ agentName: string; instance: number; type: string; workspacePath: string; branchName: string }>;
  reviewers: Array<{ agentName: string; instance: number; type: string }>;
  notificationChannels: string[];
  issueFollowUpLabel?: string;
  cleanupAfterSuccess: boolean;
  forceBypassInProgress: boolean;
  inProgressDetail?: string;
};

export function buildDryRunPlan(input: {
  workflowName: string;
  workflow: WorkflowConfig;
  config: AutohealerConfig;
  issue: Issue;
  workDir: string;
  baseBranch: string;
  skipReview: boolean;
  forceBypassInProgress: boolean;
  inProgressDetail?: string;
}): DryRunPlan {
  const { workflow, config, issue, workDir } = input;
  const builderOptions = resolveBuilderOptions(workflow, config.defaults);
  const timeouts = resolveTimeouts(workflow, config.defaults);
  const configuredBaseBranch = workflow.repo.branch;
  const baseBranchLabel = configuredBaseBranch ?? `${input.baseBranch} (repo default)`;
  const repo = parseRepository(workflow.repo.provider, workflow.repo.name);
  const builders: DryRunPlan["builders"] = [];
  const reviewers: DryRunPlan["reviewers"] = [];

  for (const agentName of workflow.agents) {
    const agent = config.agents[agentName];

    if (!agent) {
      continue;
    }

    if (agent.goal === "review_patch") {
      for (let instance = 1; instance <= agent.instances; instance += 1) {
        reviewers.push({
          agentName,
          instance,
          type: agent.type,
        });
      }
      continue;
    }

    for (let instance = 1; instance <= agent.instances; instance += 1) {
      const layout = planWorktreeLayout({
        rootDir: workDir,
        workflowName: input.workflowName,
        issueId: issue.id,
        agentName,
        instance,
      });

      builders.push({
        agentName,
        instance,
        type: agent.type,
        workspacePath: layout.workspacePath,
        branchName: layout.branchName,
      });
    }
  }

  const notificationChannels = listNotificationChannelDefinitions()
    .filter((channel) => channel.readConfig(workflow.notify))
    .map((channel) => channel.id);

  const issueFollowUp = createIssueRunFollowUp(workflow, config.defaults);

  return {
    workflowName: input.workflowName,
    issue,
    repoName: workflow.repo.name,
    repoProvider: workflow.repo.provider,
    baseBranch: input.baseBranch,
    baseBranchLabel,
    repoCachePath: join(workDir, "repos", repositoryCacheName(repo)),
    builderStrategy: builderOptions.strategy,
    maxConcurrentAgents: builderOptions.maxConcurrentAgents,
    agentTimeoutSeconds: timeouts.agentTimeoutSeconds,
    validationTimeoutSeconds: timeouts.validationTimeoutSeconds,
    maxReviewCycles: resolveMaxReviewCycles(workflow, config.defaults),
    skipReview: input.skipReview,
    validationCommands: workflow.validation?.commands ?? [],
    builders,
    reviewers,
    notificationChannels,
    issueFollowUpLabel: issueFollowUp ? issueFollowUpSideEffectLabel(issue.provider) : undefined,
    cleanupAfterSuccess: workflow.cleanup_after_success ?? false,
    forceBypassInProgress: input.forceBypassInProgress,
    inProgressDetail: input.inProgressDetail,
  };
}

export function printDryRunPlan(plan: DryRunPlan): void {
  info("Dry run: no SQLite writes, git operations, agent runs, notifications, or pull requests.");
  info("");

  if (plan.forceBypassInProgress && plan.inProgressDetail) {
    info(`Note: --force would bypass the in-progress run (${plan.inProgressDetail}).`);
    info("");
  }

  info(`Workflow: ${plan.workflowName}`);
  info(`Issue: ${plan.issue.id}`);
  info(`Title: ${plan.issue.title}`);
  if (plan.issue.url) {
    info(`URL: ${plan.issue.url}`);
  }
  info(`Repository: ${plan.repoName} (${plan.repoProvider})`);
  info(`Base branch: ${plan.baseBranchLabel}`);
  info(`Repo cache: ${plan.repoCachePath}`);
  info("");

  info(`Builder strategy: ${plan.builderStrategy}`);
  if (plan.maxConcurrentAgents !== undefined) {
    info(`Agent concurrency cap: ${plan.maxConcurrentAgents}`);
  }
  info(`Agent timeout: ${plan.agentTimeoutSeconds}s`);
  info(`Validation timeout: ${plan.validationTimeoutSeconds}s`);
  info("");

  info(`Builders (${plan.builders.length}):`);
  for (const builder of plan.builders) {
    info(`  - ${builder.agentName}-${builder.instance} (${builder.type})`);
    info(`    worktree: ${builder.workspacePath}`);
    info(`    branch: ${builder.branchName}`);
  }
  info("");

  if (plan.skipReview) {
    info("Review: skipped (--skip-review).");
  } else if (plan.reviewers.length === 0) {
    info("Review: no reviewer agents configured.");
  } else {
    info(`Review: up to ${plan.maxReviewCycles} cycle(s); all reviewers must approve.`);
    for (const reviewer of plan.reviewers) {
      info(`  - ${reviewer.agentName}-${reviewer.instance} (${reviewer.type})`);
    }
  }
  info("");

  if (plan.validationCommands.length === 0) {
    info("Validation: no commands configured.");
  } else {
    info("Validation commands:");
    for (const command of plan.validationCommands) {
      info(`  - ${command}`);
    }
  }
  info("");

  info(`Notifications: ${plan.notificationChannels.length > 0 ? plan.notificationChannels.join(", ") : "none"}`);
  if (plan.issueFollowUpLabel) {
    info(`Issue follow-up: ${plan.issueFollowUpLabel}`);
  }
  if (plan.cleanupAfterSuccess) {
    info("Post-success cleanup: enabled (worktrees removed after PR).");
  }
  info("");

  info("On success would:");
  info("  - Record run in SQLite and send run-started notifications");
  info("  - Ensure bare repo clone and create builder worktrees");
  info("  - Run builder agents, validation, and review cycles");
  info(`  - Push the selected branch and open a draft ${plan.repoProvider} pull request`);
  if (plan.notificationChannels.length > 0) {
    info("  - Send failure or PR-created notifications");
  }
}

export async function executeDryRunWorkflow(input: {
  runInput: ExecuteWorkflowRunInput;
  workflow: WorkflowConfig;
  config: AutohealerConfig;
  issue: Issue;
  workDir: string;
  inProgressStaleMinutes: number;
  runStore: RunStore;
  repoCredentials: ResolvedRepoCredentials;
}): Promise<number> {
  const blocker = checkDryRunBlocker({
    runStore: input.runStore,
    workflowName: input.runInput.workflowName,
    issue: input.issue,
    repoName: input.workflow.repo.name,
    inProgressStaleMinutes: input.inProgressStaleMinutes,
    force: input.runInput.force,
  });

  if (blocker.blocked) {
    if (blocker.reason === "existing_pull_request") {
      failure(
        `A pull request already exists for ${input.runInput.workflowName} issue ${input.issue.id}: ${blocker.detail}`,
      );
    } else {
      failure(`Run already in progress for this issue (${blocker.detail}).`);
      info("Wait for it to finish or pass --force to start another run.");
    }

    return 1;
  }

  const skip = input.runStore.shouldSkipIssueForWatch({
    workflowName: input.runInput.workflowName,
    issueId: input.issue.id,
    repoName: input.workflow.repo.name,
    inProgressStaleMinutes: input.inProgressStaleMinutes,
  });
  const forceBypassInProgress =
    input.runInput.force === true && skip.skip && skip.reason === "run_in_progress";

  const baseBranch = await resolveBaseBranch(input.workflow.repo, input.repoCredentials);
  const plan = buildDryRunPlan({
    workflowName: input.runInput.workflowName,
    workflow: input.workflow,
    config: input.config,
    issue: input.issue,
    workDir: input.workDir,
    baseBranch,
    skipReview: input.runInput.skipReview === true,
    forceBypassInProgress,
    inProgressDetail: forceBypassInProgress ? skip.detail : undefined,
  });

  printDryRunPlan(plan);
  success("Dry run completed. Re-run without --dry-run to execute.");
  return 0;
}
