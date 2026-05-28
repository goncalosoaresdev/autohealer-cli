export function parseSentryIssueReference(reference: string): string {
  const trimmed = reference.trim();

  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const issueMatch = url.pathname.match(/\/issues\/(\d+)(?:\/|$)/);

    if (issueMatch?.[1]) {
      return issueMatch[1];
    }
  } catch {
    // Fall through to the actionable error below.
  }

  throw new Error(
    [
      "Invalid Sentry issue reference.",
      "Use the numeric issue id or paste the full Sentry issue URL containing /issues/<id>/.",
    ].join(" "),
  );
}
