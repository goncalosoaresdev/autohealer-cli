import { agentAttempts, shouldRunFallback, type AgentAttempt } from "../agents/fallback.js";
import { runBuilderRace, runBuilderSequential } from "../agents/builder-race.js";
import { AgentRunner } from "../agents/agent-runner.js";
import { buildIssueContext } from "../agents/agent-contract.js";
import type { AutohealerConfig, WorkflowConfig } from "../config/schema.js";
import { resolveBuilderOptions } from "../config/resolve-builder-options.js";
import { resolveMaxReviewCycles } from "../config/resolve-max-review-cycles.js";
import { resolveTimeouts } from "../config/resolve-timeouts.js";
import type { Issue } from "../core/issue.js";
import { buildReviewFailureNotice, buildValidationFailureNotice } from "../notifications/failure-notices.js";
import type { RunFailureNotice } from "../notifications/messages.js";
import { executeReviewCycles, resolveConfigAgentName } from "../review/review-cycle.js";
import type { ReviewDecision } from "../review/review-decision.js";
import { selectPatchCandidate, type PatchCandidate } from "../review/patch-selection.js";
import { WorktreeManager } from "../repositories/worktree-manager.js";
import type { RepoGitAuth } from "../repositories/types.js";
import { abortSignalAfterSeconds, combineAbortSignals } from "../utils/timeout-signal.js";
import { ValidationRunner } from "../validation/validation-runner.js";
import { info, success, failure } from "../utils/logger.js";
import type { ReviewerTask } from "./review-phase.js";
import {
  type BuilderTask,
  logAgentResult,
  logValidationResults,
} from "./run-helpers.js";
import type { RunNotifier } from "./run-notifications.js";

export type BuilderPhaseInput = {
  workflowName: string;
  workflow: WorkflowConfig;
  config: AutohealerConfig;
  issue: Issue;
  manager: WorktreeManager;
  repoCachePath: string;
  baseBranch: string;
  repoAuth: RepoGitAuth;
  agentRunner: AgentRunner;
  validationRunner: ValidationRunner;
  secrets: string[];
  skipReview: boolean;
  runNotifier: RunNotifier;
  timerLap: (label: string) => void;
};

export type BuilderPhaseSuccess = {
  ok: true;
  selection: PatchCandidate;
  reviewDecisions: ReviewDecision[];
  reviewCyclesUsed?: number;
};

export type BuilderPhaseFailure = {
  ok: false;
};

export async function executeBuilderPhase(input: BuilderPhaseInput): Promise<BuilderPhaseSuccess | BuilderPhaseFailure> {
  const { workflow, config, issue, runNotifier } = input;
  const issueContext = buildIssueContext(issue);
  const validationCommands = workflow.validation?.commands ?? [];
  const timeouts = resolveTimeouts(workflow, config.defaults);
  const maxReviewCycles = resolveMaxReviewCycles(workflow, config.defaults);
  const builderOptions = resolveBuilderOptions(workflow, config.defaults);

  const builderTaskInputs: Array<Omit<BuilderTask, "worktree" | "key">> = [];

  for (const agentName of workflow.agents) {
    const agent = config.agents[agentName];

    if (!agent) {
      await runNotifier.failRun({
        reason: `Workflow "${input.workflowName}" references unknown agent "${agentName}".`,
      });
      return { ok: false };
    }

    if (agent.goal === "review_patch") {
      continue;
    }

    for (let instance = 1; instance <= agent.instances; instance += 1) {
      builderTaskInputs.push({
        agentName,
        agent,
        instance,
      });
    }
  }

  const reviewerTasks: ReviewerTask[] = [];

  for (const reviewerName of workflow.agents) {
    const reviewer = config.agents[reviewerName];

    if (!reviewer || reviewer.goal !== "review_patch") {
      continue;
    }

    for (let instance = 1; instance <= reviewer.instances; instance += 1) {
      reviewerTasks.push({
        reviewerName,
        reviewer,
        instance,
      });
    }
  }

  const preparedWorktrees = await Promise.all(
    builderTaskInputs.map((task) =>
      input.manager.createWorktree({
        workflowName: input.workflowName,
        issueId: issue.id,
        repoProvider: workflow.repo.provider,
        repoName: workflow.repo.name,
        baseBranch: input.baseBranch,
        repoAuth: input.repoAuth,
        repoCachePath: input.repoCachePath,
        agentName: task.agentName,
        instance: task.instance,
      }),
    ),
  );
  input.timerLap("git_worktrees");

  const builderTasks: BuilderTask[] = builderTaskInputs.map((task, index) => {
    const worktree = preparedWorktrees[index]!;
    success(`Prepared ${task.agentName}-${task.instance}: ${worktree.workspacePath}`);
    return {
      ...task,
      key: `${task.agentName}-${task.instance}`,
      worktree,
    };
  });

  let completedOrder = 0;

  const validateCandidate = async (candidate: PatchCandidate) => {
    if (validationCommands.length === 0) {
      return {
        ok: true as const,
      };
    }

    info(`Running validation for ${candidate.agentName}-${candidate.instance}...`);
    const validation = await input.validationRunner.run({
      workspacePath: candidate.workspacePath,
      commands: validationCommands,
      secrets: input.secrets,
      timeoutSeconds: timeouts.validationTimeoutSeconds,
    });

    return {
      ok: logValidationResults(candidate, validation, input.secrets),
      validation,
    };
  };

  const runBuilder = async (task: BuilderTask, attempt: AgentAttempt, raceSignal: AbortSignal): Promise<PatchCandidate> => {
    const signal = combineAbortSignals(raceSignal, abortSignalAfterSeconds(timeouts.agentTimeoutSeconds));
    info(`Running ${attempt.label}-${task.instance} with ${attempt.agent.type}...`);
    const agentResult = await input.agentRunner.run({
      workspacePath: task.worktree.workspacePath,
      workflowName: input.workflowName,
      agentName: attempt.label,
      agent: attempt.agent,
      issue,
      issueContext,
      secrets: input.secrets,
      signal,
    });

    logAgentResult(`${attempt.label}-${task.instance}`, agentResult, input.secrets);

    return {
      agentName: attempt.label,
      instance: task.instance,
      workspacePath: task.worktree.workspacePath,
      branchName: task.worktree.branchName,
      exitCode: agentResult.exitCode,
      hasChanges: agentResult.hasChanges,
      cancelled: agentResult.cancelled,
      diff: agentResult.diff,
      completedOrder: (completedOrder += 1),
    };
  };

  const builderRaceInput = {
    tasks: builderTasks,
    runTask: (task: BuilderTask, signal: AbortSignal) =>
      runBuilder(task, agentAttempts(task.agentName, task.agent)[0]!, signal),
    validateCandidate: async (candidate: PatchCandidate) => (await validateCandidate(candidate)).ok,
    onSpeculativeWinner: (candidate: PatchCandidate) => {
      success(
        `Selected speculative candidate: ${candidate.agentName}-${candidate.instance} (${candidate.workspacePath})`,
      );
    },
    log: info,
  };

  if (builderOptions.strategy === "sequential") {
    info(
      `Builder strategy: sequential (${builderTasks.length} builder(s); stops after the first validated winner).`,
    );
  } else {
    info(`Builder strategy: race (${builderTasks.length} parallel builder(s)).`);
    if (builderOptions.maxConcurrentAgents !== undefined) {
      info(`Agent concurrency cap: ${builderOptions.maxConcurrentAgents}.`);
    }
  }

  const raceResult =
    builderOptions.strategy === "sequential"
      ? await runBuilderSequential(builderRaceInput)
      : await runBuilderRace(builderRaceInput);

  const builderTimerLabel =
    builderOptions.strategy === "sequential"
      ? raceResult.speculativeWinner
        ? "builders_sequential"
        : "builders_sequential_all"
      : raceResult.speculativeWinner
        ? "builders_speculative"
        : "builders_primary";
  input.timerLap(builderTimerLabel);

  let candidates = raceResult.candidates;
  let selection = raceResult.selection;

  if (!selection.ok) {
    const fallbackTasks = builderTasks
      .map((task, index) => ({ task, candidate: candidates[index]! }))
      .filter(({ task, candidate }) => task.agent.fallback && shouldRunFallback(candidate.exitCode, candidate.hasChanges));

    if (fallbackTasks.length > 0) {
      info("No eligible primary builder result; retrying failed instances with fallback agents...");
      const fallbackCandidates = await Promise.all(
        fallbackTasks.map(({ task }) => {
          const fallbackAttempt = agentAttempts(task.agentName, task.agent)[1];
          if (!fallbackAttempt) {
            throw new Error(`Fallback missing for ${task.agentName}.`);
          }

          failure(`${task.agentName}-${task.instance} did not produce an eligible result; trying fallback ${task.agent.fallback}`);
          return runBuilder(task, fallbackAttempt, new AbortController().signal);
        }),
      );

      for (const [index, { task }] of fallbackTasks.entries()) {
        const candidateIndex = builderTasks.indexOf(task);
        candidates[candidateIndex] = fallbackCandidates[index]!;
      }

      selection = selectPatchCandidate(candidates);
      input.timerLap("builders_fallback");
    }
  }

  info("");

  if (!selection.ok) {
    await runNotifier.failRun({ reason: selection.reason });
    return { ok: false };
  }

  if (!raceResult.speculativeWinner) {
    success(
      `Selected candidate: ${selection.candidate.agentName}-${selection.candidate.instance} (${selection.candidate.workspacePath})`,
    );
  }

  if (selection.candidate.validationPassed === undefined) {
    if (validationCommands.length > 0) {
      info(`Running validation for selected candidate ${selection.candidate.agentName}-${selection.candidate.instance}...`);
      const validationResult = await validateCandidate(selection.candidate);
      selection.candidate.validationPassed = validationResult.ok;

      if (!validationResult.ok) {
        const notice = buildValidationFailureNotice(validationResult.validation);
        await runNotifier.failRun(notice);
        input.timerLap("validation");
        return { ok: false };
      }
      input.timerLap("validation");
    } else {
      selection.candidate.validationPassed = true;
      info("Validation skipped for selected candidate: no commands configured.");
    }
  } else if (validationCommands.length === 0) {
    info("Validation skipped for selected candidate: no commands configured.");
  }

  const reviewDecisions: ReviewDecision[] = [];
  let reviewCyclesUsed: number | undefined;

  if (input.skipReview) {
    info("Review skipped by --skip-review.");
  } else if (reviewerTasks.length > 0) {
    const configAgentName = resolveConfigAgentName(selection.candidate.agentName);
    const builderAgent = config.agents[configAgentName];

    if (!builderAgent) {
      await runNotifier.failRun({
        reason: `Selected builder agent "${configAgentName}" is not configured.`,
      });
      return { ok: false };
    }

    info(`Review cycles: up to ${maxReviewCycles} (from config).`);

    const reviewCycleResult = await executeReviewCycles({
      candidate: selection.candidate,
      builderAgentName: selection.candidate.agentName,
      builderAgent,
      maxReviewCycles,
      workflowName: input.workflowName,
      issue,
      issueContext,
      reviewerTasks,
      agentRunner: input.agentRunner,
      secrets: input.secrets,
      agentTimeoutSeconds: timeouts.agentTimeoutSeconds,
      runBuilderRevision: async ({ candidate, attempt, builderCycle, reviewFeedback, reviewCycle }) => {
        info(`Running ${attempt.label}-${candidate.instance} revision with ${attempt.agent.type}...`);
        const agentResult = await input.agentRunner.run({
          workspacePath: candidate.workspacePath,
          workflowName: input.workflowName,
          agentName: attempt.label,
          agent: attempt.agent,
          issue,
          issueContext,
          builderCycle,
          reviewFeedback: {
            reviewCycle,
            decisions: reviewFeedback,
          },
          secrets: input.secrets,
          timeoutSeconds: timeouts.agentTimeoutSeconds,
        });

        logAgentResult(`${attempt.label}-${candidate.instance} revision`, agentResult, input.secrets);

        return {
          ...candidate,
          exitCode: agentResult.exitCode,
          hasChanges: agentResult.hasChanges,
          cancelled: agentResult.cancelled,
          diff: agentResult.diff,
        };
      },
    });

    selection.candidate = reviewCycleResult.candidate;
    reviewDecisions.push(...reviewCycleResult.decisions);
    input.timerLap("review");

    if (!reviewCycleResult.passed) {
      const notice = buildReviewFailureNotice({
        reviewCyclesUsed: reviewCycleResult.reviewCyclesUsed,
        maxReviewCycles,
        decisions: reviewCycleResult.decisions,
        reviewerCount: reviewerTasks.length,
        failureReason: reviewCycleResult.failureReason,
      });
      await runNotifier.failRun(notice);
      return { ok: false };
    }

    reviewCyclesUsed = reviewCycleResult.reviewCyclesUsed;
    info(`Review approved after ${reviewCycleResult.reviewCyclesUsed} cycle(s).`);
  } else {
    info("No reviewer agents configured.");
  }

  return {
    ok: true,
    selection: selection.candidate,
    reviewDecisions,
    reviewCyclesUsed,
  };
}
