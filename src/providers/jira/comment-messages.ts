import type { RunFailureNotice } from "../../notifications/messages.js";
import { redactFailureNotice } from "../../utils/redact-notice.js";

export function formatJiraRunStartedMessage(): string {
  return "Autohealer started working on this issue.";
}

export function formatJiraPullRequestMessage(pullRequestUrl: string): string {
  return `Autohealer created a draft pull request: ${pullRequestUrl}`;
}

export function formatJiraRunFailedMessage(notice: RunFailureNotice, secrets: string[]): string {
  const redacted = redactFailureNotice(notice, secrets);
  const lines = [`Autohealer run failed: ${redacted.reason}`];

  for (const detail of redacted.details ?? []) {
    lines.push(`${detail.name}: ${detail.value}`);
  }

  return lines.join("\n\n");
}
