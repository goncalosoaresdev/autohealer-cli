import type { RunFailureNotice } from "../../notifications/messages.js";
import { redactSecrets } from "../../utils/redact.js";

const DISCORD_THREAD_MESSAGE_MAX = 2000;

export function formatThreadRunStartedMessage(): string {
  return truncateThreadMessage(
    [
      "**Autohealer** started working on this support post.",
      "You'll get another message here when a draft pull request is ready or if the run fails.",
    ].join("\n"),
  );
}

export function formatThreadRunFailedMessage(notice: RunFailureNotice, secrets: string[]): string {
  const redactedReason = redactSecrets(notice.reason, secrets);
  const sections = ["**Autohealer** could not complete a fix for this post.", "", `**Reason:** ${redactedReason}`];

  for (const detail of notice.details ?? []) {
    sections.push("", `**${detail.name}**`, redactSecrets(detail.value, secrets));
  }

  return truncateThreadMessage(sections.join("\n"));
}

export function formatThreadPullRequestMessage(pullRequestUrl: string): string {
  return truncateThreadMessage(
    ["**Autohealer** created a draft pull request:", pullRequestUrl].join("\n"),
  );
}

function truncateThreadMessage(value: string): string {
  if (value.length <= DISCORD_THREAD_MESSAGE_MAX) {
    return value;
  }

  return `${value.slice(0, DISCORD_THREAD_MESSAGE_MAX - 3)}...`;
}
