import type { Issue } from "../core/issue.js";

export type RunNotificationInput = {
  workflowName: string;
  repoName: string;
  issue: Issue;
};

export type PullRequestNotificationInput = RunNotificationInput & {
  pullRequestUrl: string;
};

export type FailureDetailField = {
  name: string;
  value: string;
};

export type RunFailureNotice = {
  reason: string;
  details?: FailureDetailField[];
};

export type FailureNotificationInput = RunNotificationInput & RunFailureNotice;

const DISCORD_DESCRIPTION_MAX = 4096;
const DISCORD_FIELD_VALUE_MAX = 1024;

export function runStartedMessage(input: RunNotificationInput) {
  return {
    title: "Autohealer run started",
    description: input.issue.title,
    fields: commonFields(input),
  };
}

export function pullRequestCreatedMessage(input: PullRequestNotificationInput) {
  return {
    title: "Autohealer created a draft PR",
    description: input.issue.title,
    fields: [
      ...commonFields(input),
      {
        name: "Pull request",
        value: input.pullRequestUrl,
      },
    ],
  };
}

export function runFailedMessage(input: FailureNotificationInput) {
  return {
    title: "Autohealer run failed",
    description: formatFailureDescription(input.reason, input.details),
    fields: commonFields(input),
  };
}

export function formatFailureDescription(reason: string, details?: FailureDetailField[]): string {
  const sections = [reason.trim()];

  for (const detail of details ?? []) {
    sections.push("", `**${detail.name}**`, truncateField(detail.value));
  }

  return truncateDescription(sections.join("\n"));
}

function truncateField(value: string): string {
  const normalized = value.trim();

  if (normalized.length <= DISCORD_FIELD_VALUE_MAX) {
    return normalized;
  }

  return `${normalized.slice(0, DISCORD_FIELD_VALUE_MAX - 3)}...`;
}

function truncateDescription(value: string): string {
  if (value.length <= DISCORD_DESCRIPTION_MAX) {
    return value;
  }

  return `${value.slice(0, DISCORD_DESCRIPTION_MAX - 3)}...`;
}

function commonFields(input: RunNotificationInput) {
  return [
    {
      name: "Workflow",
      value: input.workflowName,
    },
    {
      name: "Repository",
      value: input.repoName,
    },
    {
      name: "Issue",
      value: input.issue.url ?? input.issue.id,
    },
  ];
}
