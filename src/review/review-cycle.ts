import { agentAttempts, type AgentAttempt } from "../agents/fallback.js";
import type { AgentRunner } from "../agents/agent-runner.js";
import type { IssueContext } from "../agents/agent-contract.js";
import type { AgentConfig } from "../config/schema.js";
import type { Issue } from "../core/issue.js";
import { executeReviewPhase, type ReviewPhaseInput, type ReviewPhaseResult, type ReviewerTask } from "../commands/review-phase.js";
import type { PatchCandidate } from "./patch-selection.js";
import type { ReviewDecision } from "./review-decision.js";
import { failure, info } from "../utils/logger.js";

export type ReviewCycleInput = {
  candidate: PatchCandidate;
  builderAgentName: string;
  builderAgent: AgentConfig;
  maxReviewCycles: number;
  workflowName: string;
  issue: Issue;
  issueContext: IssueContext;
  reviewerTasks: ReviewerTask[];
  agentRunner: AgentRunner;
  secrets: string[];
  agentTimeoutSeconds: number;
  runBuilderRevision: (input: {
    candidate: PatchCandidate;
    attempt: AgentAttempt;
    builderCycle: number;
    reviewFeedback: ReviewDecision[];
    reviewCycle: number;
  }) => Promise<PatchCandidate>;
  runReview?: (input: ReviewPhaseInput) => Promise<ReviewPhaseResult>;
};

export type ReviewCycleResult = {
  decisions: ReviewDecision[];
  passed: boolean;
  candidate: PatchCandidate;
  reviewCyclesUsed: number;
  failureReason?: string;
  lastReviewDecisions: ReviewDecision[];
};

export function resolveConfigAgentName(agentName: string): string {
  const separatorIndex = agentName.indexOf(":");

  if (separatorIndex === -1) {
    return agentName;
  }

  return agentName.slice(0, separatorIndex);
}

export function resolveBuilderAttempt(agentName: string, agent: AgentConfig): AgentAttempt {
  const attempts = agentAttempts(resolveConfigAgentName(agentName), agent);
  return attempts.find((attempt) => attempt.label === agentName) ?? attempts[0]!;
}

export async function executeReviewCycles(input: ReviewCycleInput): Promise<ReviewCycleResult> {
  let candidate = input.candidate;
  const allDecisions: ReviewDecision[] = [];
  let lastReviewDecisions: ReviewDecision[] = [];
  const runReview = input.runReview ?? executeReviewPhase;

  for (let reviewCycle = 1; reviewCycle <= input.maxReviewCycles; reviewCycle += 1) {
    info(`Review cycle ${reviewCycle}/${input.maxReviewCycles}...`);

    const reviewResult = await runReview({
      candidate,
      workflowName: input.workflowName,
      issue: input.issue,
      issueContext: input.issueContext,
      reviewerTasks: input.reviewerTasks,
      agentRunner: input.agentRunner,
      secrets: input.secrets,
      agentTimeoutSeconds: input.agentTimeoutSeconds,
    });

    lastReviewDecisions = reviewResult.decisions;
    allDecisions.push(...reviewResult.decisions);

    if (reviewResult.passed) {
      return {
        decisions: allDecisions,
        passed: true,
        candidate,
        reviewCyclesUsed: reviewCycle,
        lastReviewDecisions,
      };
    }

    const needsChanges = reviewResult.decisions.some((decision) => decision.status === "needs_changes");

    if (!needsChanges || reviewCycle >= input.maxReviewCycles) {
      if (reviewCycle >= input.maxReviewCycles && needsChanges) {
        failure(`Review did not approve the patch after ${input.maxReviewCycles} cycle(s).`);
      }

      return {
        decisions: allDecisions,
        passed: false,
        candidate,
        reviewCyclesUsed: reviewCycle,
        failureReason:
          reviewCycle >= input.maxReviewCycles && needsChanges
            ? `Review did not approve the patch after ${input.maxReviewCycles} cycle(s).`
            : "Review rejected the patch.",
        lastReviewDecisions,
      };
    }

    const builderCycle = reviewCycle + 1;
    info(`Review requested changes; running builder revision (review cycle ${reviewCycle + 1})...`);

    candidate = await input.runBuilderRevision({
      candidate,
      attempt: resolveBuilderAttempt(input.builderAgentName, input.builderAgent),
      builderCycle,
      reviewFeedback: reviewResult.decisions,
      reviewCycle,
    });

    if (candidate.cancelled || candidate.exitCode !== 0) {
      failure(`Builder revision failed during review cycle ${reviewCycle + 1}.`);

      return {
        decisions: allDecisions,
        passed: false,
        candidate,
        reviewCyclesUsed: reviewCycle,
        failureReason: `Builder revision failed during review cycle ${reviewCycle + 1}.`,
        lastReviewDecisions,
      };
    }

    if (!candidate.hasChanges) {
      failure(`Builder revision did not update the worktree during review cycle ${reviewCycle + 1}.`);

      return {
        decisions: allDecisions,
        passed: false,
        candidate,
        reviewCyclesUsed: reviewCycle,
        failureReason: `Builder revision did not update the worktree during review cycle ${reviewCycle + 1}.`,
        lastReviewDecisions,
      };
    }
  }

  return {
    decisions: allDecisions,
    passed: false,
    candidate,
    reviewCyclesUsed: input.maxReviewCycles,
    lastReviewDecisions,
  };
}
