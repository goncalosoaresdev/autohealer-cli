import { parseGithubIssueRepoName } from "./reference.js";

export function defaultGithubWatchSearchQuery(repoName: string, runLabel: string): string {
  return buildGithubWatchSearchQuery(repoName, runLabel);
}

export function buildGithubWatchSearchQuery(
  repoName: string,
  runLabel: string,
  extraQuery?: string,
): string {
  const { owner, repo } = parseGithubIssueRepoName(repoName);
  const scope = [`repo:${owner}/${repo}`, "is:issue", "is:open", `label:${quoteSearchTerm(runLabel)}`];
  const extra = extraQuery?.trim();

  if (!extra) {
    return scope.join(" ");
  }

  return `${scope.join(" ")} ${extra}`;
}

function quoteSearchTerm(value: string): string {
  return value.includes(" ") ? `"${value}"` : value;
}
