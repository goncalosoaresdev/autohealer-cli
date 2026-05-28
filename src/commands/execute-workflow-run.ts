import { loadConfig } from "../config/load-config.js";
import { resolveWorkflow } from "../config/resolve-workflow.js";
import {
  collectNotificationRunSecrets,
  createWorkflowNotifiers,
} from "../notifications/index.js";
import {
  collectIssueRunSecrets,
  createIssueRunFollowUp,
  loadWorkflowIssue,
  MissingIssueCredentialError,
  MissingRunLabelError,
  MissingRunTagError,
} from "../providers/index.js";
import {
  collectRepoRunSecrets,
  createPullRequestClient,
  MissingRepoCredentialError,
  repoCredentialEnvHint,
  requireRepoCredentials,
  resolveBaseBranch,
  toRepoGitAuth,
} from "../repositories/index.js";
import { WorktreeManager } from "../repositories/worktree-manager.js";
import { collectRunSecrets } from "../utils/collect-secrets.js";
import { failure, info, success } from "../utils/logger.js";
import { createRunTimer } from "../utils/timing.js";
import { RunStore, resolveStateDatabasePath } from "../state/run-store.js";
import { AgentRunner } from "../agents/agent-runner.js";
import { resolveBuilderOptions } from "../config/resolve-builder-options.js";
import {
  createAgentConcurrencyLimiter,
  unlimitedAgentConcurrency,
} from "../utils/agent-concurrency.js";
import { ValidationRunner } from "../validation/validation-runner.js";
import { executeBuilderPhase } from "./builder-phase.js";
import { finalizeSuccessfulRun } from "./finalize-run.js";
import { executeDryRunWorkflow } from "./run-dry-run-plan.js";
import { createRunNotifier, type RunNotifier } from "./run-notifications.js";
import { ensureLocalOrCloudSession, NotAuthenticatedError, NotEntitledError } from "../auth/index.js";
import { defaultWorkDir } from "../paths.js";
import type { ExecuteWorkflowRunInput } from "./run-helpers.js";

export { defaultWorkDir } from "../paths.js";
export type { ExecuteWorkflowRunInput } from "./run-helpers.js";

export function resolveInProgressStaleMinutes(workflow: {
  issue: { watch?: { in_progress_stale_minutes?: number } };
}): number {
  return workflow.issue.watch?.in_progress_stale_minutes ?? 720;
}

function runFailureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function executeWorkflowRun(input: ExecuteWorkflowRunInput): Promise<number> {
  const timer = createRunTimer(info);
  const config = await loadConfig(input.configPath);
  const resolvedWorkflow = resolveWorkflow(config, input.workflowName);

  if (!resolvedWorkflow.ok) {
    failure(`Unknown workflow "${input.workflowName}".`);
    info("");
    info("Available workflows:");
    for (const availableWorkflow of resolvedWorkflow.availableWorkflows) {
      info(`  - ${availableWorkflow}`);
    }
    return 1;
  }

  const workflow = resolvedWorkflow.workflow;
  const workDir = input.workDir ?? defaultWorkDir();
  const inProgressStaleMinutes = resolveInProgressStaleMinutes(workflow);

  try {
    await ensureLocalOrCloudSession(workDir);
  } catch (error) {
    if (error instanceof NotAuthenticatedError || error instanceof NotEntitledError) {
      failure(error.message);
      return 1;
    }

    throw error;
  }

  const runStore = RunStore.open(resolveStateDatabasePath(workDir));
  let runId: number | undefined = input.runId;
  let runSettled = false;
  let runNotifier: RunNotifier | undefined;

  const abortClaimedRun = (reason: string): number => {
    if (runId !== undefined) {
      runStore.completeFailed(runId, reason);
      runSettled = true;
    }

    return 1;
  };

  try {
    const manager = new WorktreeManager({
      rootDir: workDir,
    });
    const builderOptions = resolveBuilderOptions(workflow, config.defaults);
    const agentRunner = new AgentRunner({
      concurrencyLimiter:
        builderOptions.maxConcurrentAgents !== undefined
          ? createAgentConcurrencyLimiter(builderOptions.maxConcurrentAgents)
          : unlimitedAgentConcurrency(),
    });
    const validationRunner = new ValidationRunner();
    let repoCredentials;

    try {
      repoCredentials = requireRepoCredentials(workflow.repo, config.defaults);
    } catch (error) {
      if (error instanceof MissingRepoCredentialError) {
        failure(`${error.message} (workflow "${input.workflowName}")`);
        info(repoCredentialEnvHint(workflow.repo.provider));
        return abortClaimedRun(error.message);
      }

      throw error;
    }

    const repoAuth = toRepoGitAuth(workflow.repo, repoCredentials);
    const pullRequestClient = createPullRequestClient(workflow.repo.provider);
    const secrets = collectRunSecrets({
      extraSecrets: [
        ...collectRepoRunSecrets(workflow.repo, config.defaults),
        ...collectIssueRunSecrets(workflow, config.defaults),
        ...collectNotificationRunSecrets(workflow.notify),
      ],
    });
    const workflowNotifiers = createWorkflowNotifiers(workflow.notify);
    const issueFollowUp = createIssueRunFollowUp(workflow, config.defaults);

    let issue;

    try {
      const loadedIssue = await loadWorkflowIssue({
        workflow,
        defaults: config.defaults,
        issueReference: input.issueReference,
        force: input.force,
      });
      issue = loadedIssue.issue;
      timer.lap(loadedIssue.timerLabel);
    } catch (error) {
      if (
        error instanceof MissingIssueCredentialError ||
        error instanceof MissingRunTagError ||
        error instanceof MissingRunLabelError
      ) {
        failure(error.message);
        return abortClaimedRun(error.message);
      }

      throw error;
    }

    if (input.dryRun) {
      if (runId !== undefined) {
        failure("Dry run cannot be combined with a pre-claimed watch run.");
        return 1;
      }

      return executeDryRunWorkflow({
        runInput: input,
        workflow,
        config,
        issue,
        workDir,
        inProgressStaleMinutes,
        runStore,
        repoCredentials,
      });
    }

    runNotifier = createRunNotifier({
      workflowName: input.workflowName,
      repoName: workflow.repo.name,
      issue,
      workflowNotifiers,
      issueFollowUp,
      secrets,
      completeFailed: (reason) => {
        if (runId !== undefined) {
          runStore.completeFailed(runId, reason);
          runSettled = true;
        }
      },
    });

    if (runId === undefined && !input.force) {
      const claim = runStore.claimIssueForWatch({
        workflowName: input.workflowName,
        issueProvider: issue.provider,
        issueId: issue.id,
        repoName: workflow.repo.name,
        inProgressStaleMinutes,
      });

      if (!claim.claimed) {
        if (claim.reason === "existing_pull_request") {
          failure(
            `A pull request already exists for ${input.workflowName} issue ${issue.id}: ${claim.detail}`,
          );
        } else {
          failure(`Run already in progress for this issue (${claim.detail}).`);
          info("Wait for it to finish or pass --force to start another run.");
        }

        return 1;
      }

      runId = claim.runId;
    } else if (runId === undefined) {
      runStore.expireStaleStartedRunsForIssue({
        workflowName: input.workflowName,
        issueId: issue.id,
        repoName: workflow.repo.name,
        inProgressStaleMinutes,
      });

      runId = runStore.startRun({
        workflowName: input.workflowName,
        issueProvider: issue.provider,
        issueId: issue.id,
        repoName: workflow.repo.name,
      });
    }

    runNotifier.sendRunStarted();

    const configuredBaseBranch = workflow.repo.branch;
    const baseBranch = await resolveBaseBranch(workflow.repo, repoCredentials);
    const baseBranchLabel = configuredBaseBranch ?? `${baseBranch} (repo default)`;

    info(`Workflow: ${input.workflowName}`);
    info(`Issue: ${issue.id}`);
    info(`Title: ${issue.title}`);
    if (issue.url) {
      info(`URL: ${issue.url}`);
    }
    info(`Repository: ${workflow.repo.name}`);
    info(`Base branch: ${baseBranchLabel}`);
    info("");

    const { repoCachePath } = await manager.ensureRepository({
      repoProvider: workflow.repo.provider,
      repoName: workflow.repo.name,
      baseBranch,
      repoAuth,
    });
    timer.lap("git_fetch");

    const builderResult = await executeBuilderPhase({
      workflowName: input.workflowName,
      workflow,
      config,
      issue,
      manager,
      repoCachePath,
      baseBranch,
      repoAuth,
      agentRunner,
      validationRunner,
      secrets,
      skipReview: input.skipReview === true,
      runNotifier,
      timerLap: (label) => timer.lap(label),
    });

    if (!builderResult.ok) {
      timer.summary();
      return 1;
    }

    const existingPullRequest = runStore.findSuccessfulPullRequest({
      workflowName: input.workflowName,
      issueId: issue.id,
      repoName: workflow.repo.name,
    });

    if (existingPullRequest) {
      await runNotifier.failRun({
        reason: `A pull request already exists for ${input.workflowName} issue ${issue.id}.`,
        details: [
          {
            name: "Existing pull request",
            value: existingPullRequest.pullRequestUrl,
          },
        ],
      });
      timer.summary();
      return 1;
    }

    await finalizeSuccessfulRun({
      workflowName: input.workflowName,
      workflow,
      issue,
      baseBranch,
      selection: builderResult.selection,
      reviewDecisions: builderResult.reviewDecisions,
      reviewCyclesUsed: builderResult.reviewCyclesUsed,
      manager,
      repoCredentials,
      repoAuth,
      pullRequestClient,
      runId,
      completeSuccess: (result) => {
        if (runId !== undefined) {
          runStore.completeSuccess(runId, result);
          runSettled = true;
        }
      },
      issueFollowUp,
    });
    timer.lap(`${workflow.repo.provider}_pr`);

    success("Run completed.");
    timer.summary();
    return 0;
  } catch (error) {
    const message = runFailureMessage(error);

    if (runNotifier && !runSettled) {
      await runNotifier.failRun({ reason: message });
      runSettled = true;
    } else if (runId !== undefined && !runSettled) {
      runStore.completeFailed(runId, message);
      runSettled = true;
      failure(message);
    } else {
      failure(message);
    }

    timer.summary();
    return 1;
  } finally {
    runStore.close();
  }
}
