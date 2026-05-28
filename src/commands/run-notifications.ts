import type { Issue } from "../core/issue.js";
import {
  sendWorkflowNotification,
  type Notifier,
} from "../notifications/index.js";
import { type RunFailureNotice, runFailedMessage, runStartedMessage } from "../notifications/messages.js";
import { issueFollowUpSideEffectLabel } from "../providers/issue-follow-up-label.js";
import type { IssueRunFollowUp } from "../providers/types.js";
import { redactFailureNotice } from "../utils/redact-notice.js";
import { failure, info } from "../utils/logger.js";

export type RunNotifier = {
  notifyFailure: (notice: RunFailureNotice) => Promise<void>;
  failRun: (notice: RunFailureNotice) => Promise<void>;
  sendRunStarted: () => void;
};

export function createRunNotifier(input: {
  workflowName: string;
  repoName: string;
  issue: Issue;
  workflowNotifiers: Notifier[];
  issueFollowUp?: IssueRunFollowUp;
  secrets: string[];
  completeFailed: (reason: string) => void;
}): RunNotifier {
  const followUpLabel = issueFollowUpSideEffectLabel(input.issue.provider);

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

  const notifyFailure = async (notice: RunFailureNotice) => {
    const redactedNotice = redactFailureNotice(notice, input.secrets);

    if (input.workflowNotifiers.length > 0) {
      await sendWorkflowNotification(
        input.workflowNotifiers,
        sendNotification,
        runFailedMessage({
          workflowName: input.workflowName,
          repoName: input.repoName,
          issue: input.issue,
          ...redactedNotice,
        }),
      );
    }

    if (input.issueFollowUp) {
      await sendSideEffect(followUpLabel, () =>
        input.issueFollowUp!.onRunFailed(input.issue, redactedNotice, input.secrets),
      );
    }
  };

  const failRun = async (notice: RunFailureNotice) => {
    input.completeFailed(notice.reason);
    failure(notice.reason);
    await notifyFailure(notice);
  };

  const sendRunStarted = () => {
    if (input.workflowNotifiers.length > 0) {
      void sendWorkflowNotification(
        input.workflowNotifiers,
        sendNotification,
        runStartedMessage({
          workflowName: input.workflowName,
          repoName: input.repoName,
          issue: input.issue,
        }),
      );
    }

    if (input.issueFollowUp) {
      void sendSideEffect(followUpLabel, () => input.issueFollowUp!.onRunStarted(input.issue));
    }
  };

  return {
    notifyFailure,
    failRun,
    sendRunStarted,
  };
}
