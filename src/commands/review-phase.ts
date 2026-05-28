import { agentAttempts, type AgentAttempt } from "../agents/fallback.js";
import { AgentRunner } from "../agents/agent-runner.js";
import type { IssueContext } from "../agents/agent-contract.js";
import type { AgentConfig } from "../config/schema.js";
import type { Issue } from "../core/issue.js";
import { parseReviewResult, reviewPassed, type ReviewDecision } from "../review/review-decision.js";
import type { PatchCandidate } from "../review/patch-selection.js";
import { abortSignalAfterSeconds } from "../utils/timeout-signal.js";
import { failure, info, success } from "../utils/logger.js";

export type ReviewerTask = {
  reviewerName: string;
  reviewer: AgentConfig;
  instance: number;
};

export type ReviewPhaseInput = {
  candidate: PatchCandidate;
  workflowName: string;
  issue: Issue;
  issueContext: IssueContext;
  reviewerTasks: ReviewerTask[];
  agentRunner: AgentRunner;
  secrets: string[];
  agentTimeoutSeconds: number;
};

export type ReviewPhaseResult = {
  decisions: ReviewDecision[];
  passed: boolean;
};

export async function executeReviewPhase(input: ReviewPhaseInput): Promise<ReviewPhaseResult> {
  const reviewDecisions: ReviewDecision[] = [];

  const runReview = async (task: ReviewerTask, attempt: AgentAttempt) => {
    info(`Running ${attempt.label}-${task.instance} review with ${attempt.agent.type}...`);
    const reviewResult = await input.agentRunner.run({
      workspacePath: input.candidate.workspacePath,
      workflowName: input.workflowName,
      agentName: attempt.label,
      agent: attempt.agent,
      issue: input.issue,
      issueContext: input.issueContext,
      patchDiff: input.candidate.diff,
      secrets: input.secrets,
      timeoutSeconds: input.agentTimeoutSeconds,
    });

    return {
      task,
      attempt,
      reviewResult,
      decision: parseReviewResult(reviewResult.resultJson, reviewResult.lastMessage, {
        exitCode: reviewResult.exitCode,
        stderr: reviewResult.stderr,
        stdout: reviewResult.stdout,
      }).decision,
    };
  };

  let reviewRuns = await Promise.all(
    input.reviewerTasks.map((task) => runReview(task, agentAttempts(task.reviewerName, task.reviewer)[0]!)),
  );

  const operationalFailures = reviewRuns.filter((run) => run.reviewResult.exitCode !== 0 && run.task.reviewer.fallback);

  if (operationalFailures.length > 0) {
    info("Retrying operationally failed reviewers with fallback agents...");
    const fallbackRuns = await Promise.all(
      operationalFailures.map((failedRun) => {
        const fallbackAttempt = agentAttempts(failedRun.task.reviewerName, failedRun.task.reviewer)[1];
        if (!fallbackAttempt) {
          throw new Error(`Fallback missing for ${failedRun.task.reviewerName}.`);
        }

        failure(
          `${failedRun.task.reviewerName}-${failedRun.task.instance} review failed operationally; trying fallback ${failedRun.task.reviewer.fallback}`,
        );
        return runReview(failedRun.task, fallbackAttempt);
      }),
    );

    for (const [index, failedRun] of operationalFailures.entries()) {
      const runIndex = reviewRuns.indexOf(failedRun);
      reviewRuns[runIndex] = fallbackRuns[index]!;
    }
  }

  for (const reviewRun of reviewRuns) {
    reviewDecisions.push(reviewRun.decision);

    if (reviewRun.decision.status === "approved") {
      success(`${reviewRun.attempt.label}-${reviewRun.task.instance} approved selected patch`);
    } else {
      failure(`${reviewRun.attempt.label}-${reviewRun.task.instance} ${reviewRun.decision.status}: ${reviewRun.decision.summary}`);
      for (const requiredChange of reviewRun.decision.requiredChanges) {
        info(`  - ${requiredChange}`);
      }
    }

    info("Review logs:");
    info(`  stdout: ${reviewRun.reviewResult.stdoutLogPath}`);
    info(`  stderr: ${reviewRun.reviewResult.stderrLogPath}`);
  }

  return {
    decisions: reviewDecisions,
    passed: reviewPassed(reviewDecisions),
  };
}
