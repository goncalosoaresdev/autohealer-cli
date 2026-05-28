export function defaultJiraWatchQuery(project: string, runLabel: string): string {
  return buildJiraWatchQuery(project, runLabel);
}

/** Scoped JQL: project, run label, and open issues; optional extra filters are ANDed in. */
export function buildJiraWatchQuery(project: string, runLabel: string, extraJql?: string): string {
  const scope = [
    `project = ${formatJiraProject(project)}`,
    `labels = "${escapeJiraQuotedString(runLabel)}"`,
    "statusCategory != Done",
  ];
  const extra = extraJql?.trim();

  if (!extra) {
    return `${scope.join(" AND ")} ORDER BY updated DESC`;
  }

  return `${scope.join(" AND ")} AND (${extra}) ORDER BY updated DESC`;
}

function formatJiraProject(project: string): string {
  const trimmed = project.trim();

  if (/^[A-Z][A-Z0-9]+$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  return `"${escapeJiraQuotedString(trimmed)}"`;
}

function escapeJiraQuotedString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
