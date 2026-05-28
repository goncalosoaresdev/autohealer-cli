import { parseGithubRepository } from "../../repositories/repository.js";

const ISSUE_NUMBER_PATTERN = /^\d+$/;

export function parseGithubIssueReference(reference: string, repoName: string): string {
  const trimmed = reference.trim();

  if (ISSUE_NUMBER_PATTERN.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const repo = parseGithubRepository(repoName);
    const issueMatch = url.pathname.match(
      new RegExp(`/${repo.owner}/${repo.name}/issues/(\\d+)`, "i"),
    );

    if (issueMatch?.[1]) {
      return issueMatch[1];
    }

    const genericMatch = url.pathname.match(/\/issues\/(\d+)(?:\/|$)/);

    if (genericMatch?.[1]) {
      return genericMatch[1];
    }
  } catch {
    // Fall through to the actionable error below.
  }

  throw new Error(
    [
      "Invalid GitHub issue reference.",
      `Use the issue number or paste the full GitHub issue URL for ${repoName}.`,
    ].join(" "),
  );
}

export function resolveGithubIssuesRepoName(issue: { name?: string }, fallbackRepoName?: string): string {
  const name = issue.name ?? fallbackRepoName;

  if (!name) {
    throw new Error("GitHub Issues requires issue.name or workflow.repo.name.");
  }

  return name;
}

export function parseGithubIssueRepoName(repoName: string): { owner: string; repo: string } {
  const parsed = parseGithubRepository(repoName);

  return {
    owner: parsed.owner,
    repo: parsed.name,
  };
}
