const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9]+-\d+$/i;

export function parseJiraIssueReference(reference: string): string {
  const trimmed = reference.trim();

  if (ISSUE_KEY_PATTERN.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  try {
    const url = new URL(trimmed);
    const browseMatch = url.pathname.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);

    if (browseMatch?.[1]) {
      return browseMatch[1].toUpperCase();
    }
  } catch {
    // Fall through to the actionable error below.
  }

  throw new Error(
    [
      "Invalid Jira issue reference.",
      "Use the issue key (e.g. BACKEND-42) or paste the full Jira browse URL.",
    ].join(" "),
  );
}

export { buildJiraWatchQuery, defaultJiraWatchQuery } from "./watch-query.js";
