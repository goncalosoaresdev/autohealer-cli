import {
  createWorkflowNotifiers,
  sendWorkflowNotification,
} from "../notifications/index.js";
import { pullRequestCreatedMessage } from "../notifications/messages.js";
import type { Issue } from "../core/issue.js";
import type { WorkflowConfig } from "../config/schema.js";
import type { ReviewDecision } from "../review/review-decision.js";
import type { PatchCandidate } from "../review/patch-selection.js";
import { WorktreeManager } from "../repositories/worktree-manager.js";
import type { PullRequestClient, ResolvedRepoCredentials } from "../repositories/types.js";
import type { IssueRunFollowUp } from "../providers/types.js";
import { issueFollowUpSideEffectLabel } from "../providers/issue-follow-up-label.js";
import { failure, info, success } from "../utils/logger.js";

export type FinalizeRunInput = {
  workflowName: string;
  workflow: WorkflowConfig;
  issue: Issue;
  baseBranch: string;
  selection: PatchCandidate;
  reviewDecisions: ReviewDecision[];
  reviewCyclesUsed?: number;
  manager: WorktreeManager;
  repoCredentials: ResolvedRepoCredentials;
  repoAuth: Parameters<WorktreeManager["commitAndPush"]>[0]["repoAuth"];
  pullRequestClient: PullRequestClient;
  runId?: number;
  completeSuccess: (input: {
    pullRequestUrl: string;
    selectedAgent: string;
    reviewCyclesUsed?: number;
  }) => void;
  issueFollowUp?: IssueRunFollowUp;
};

export async function finalizeSuccessfulRun(input: FinalizeRunInput): Promise<void> {
  const workflowNotifiers = createWorkflowNotifiers(input.workflow.notify);

  const sendSideEffect = async (label: string, send: () => Promise<void>) => {
    try {
      await send();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failure(`${label} failed: ${message}`);
    }
  };

  const sendNotification = async (send: () => Promise<void>) => {
    await sendSideEffect("Notification", send);
  };

  info("Creating pull request...");
  await input.manager.commitAndPush({
    workspacePath: input.selection.workspacePath,
    branchName: input.selection.branchName,
    repoAuth: input.repoAuth,
    message: `[autohealer] Fix ${input.issue.provider} issue ${input.issue.id}`,
  });

  const pullRequest = await input.pullRequestClient.createDraftPullRequest({
    token: input.repoCredentials.token,
    username: input.repoCredentials.username,
    repoName: input.workflow.repo.name,
    baseBranch: input.baseBranch,
    headBranch: input.selection.branchName,
    issue: input.issue,
    candidate: input.selection,
    reviewDecisions: input.reviewDecisions,
  });

  success(`Created draft PR: ${pullRequest.url}`);

  if (workflowNotifiers.length > 0) {
    await sendWorkflowNotification(
      workflowNotifiers,
      sendNotification,
      pullRequestCreatedMessage({
        workflowName: input.workflowName,
        repoName: input.workflow.repo.name,
        issue: input.issue,
        pullRequestUrl: pullRequest.url,
      }),
    );
  }

  if (input.issueFollowUp) {
    await sendSideEffect(issueFollowUpSideEffectLabel(input.issue.provider), () =>
      input.issueFollowUp!.onPullRequestCreated(input.issue, pullRequest.url),
    );
  }

  if (input.runId !== undefined) {
    input.completeSuccess({
      pullRequestUrl: pullRequest.url,
      selectedAgent: `${input.selection.agentName}-${input.selection.instance}`,
      reviewCyclesUsed: input.reviewCyclesUsed,
    });
  }

  if (input.workflow.cleanup_after_success) {
    const cleanResult = await input.manager.cleanWorkspaces({
      workflowName: input.workflowName,
      issueId: input.issue.id,
    });

    if (cleanResult.removedWorkspaces.length > 0) {
      success(
        `Cleaned ${cleanResult.removedWorkspaces.length} workspace(s) for issue ${input.issue.id} after successful PR.`,
      );
    }
  }
}
