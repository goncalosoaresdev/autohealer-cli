import type { Octokit } from "@octokit/rest";
import type { IssueCandidate } from "../types.js";
import { failure, info } from "../../utils/logger.js";

type GithubListItem = {
  number?: unknown;
  title?: unknown;
  html_url?: unknown;
  pull_request?: unknown;
};

export async function listGithubIssueWatchCandidates(input: {
  octokit: Octokit;
  owner: string;
  repo: string;
  runLabel: string;
  query: string;
  limit: number;
}): Promise<IssueCandidate[]> {
  try {
    const response = await input.octokit.rest.search.issuesAndPullRequests({
      q: input.query,
      sort: "updated",
      order: "desc",
      per_page: input.limit,
    });

    return mapGithubWatchItems(response.data.items ?? []);
  } catch (error) {
    if (!shouldFallbackFromSearch(error)) {
      throw error;
    }

    if (!isGithubApiError(error)) {
      throw error;
    }

    logGithubSearchRateLimit(error);
    info("GitHub issue search unavailable; falling back to issues list API...");

    const response = await input.octokit.rest.issues.listForRepo({
      owner: input.owner,
      repo: input.repo,
      state: "open",
      labels: input.runLabel,
      sort: "updated",
      direction: "desc",
      per_page: input.limit,
    });

    return mapGithubWatchItems(response.data);
  }
}

type GithubApiError = {
  status: number;
  response?: { headers?: Record<string, unknown> };
};

function isGithubApiError(error: unknown): error is GithubApiError {
  return Boolean(error) && typeof error === "object" && typeof (error as GithubApiError).status === "number";
}

function shouldFallbackFromSearch(error: unknown): boolean {
  if (!isGithubApiError(error)) {
    return false;
  }

  // 422 is a validation error (bad query) — do not mask it with the list API fallback.
  return error.status === 403;
}

function logGithubSearchRateLimit(error: GithubApiError): void {
  const headers = error.response?.headers ?? {};
  const remaining = readHeader(headers, "x-ratelimit-remaining");
  const reset = readHeader(headers, "x-ratelimit-reset");
  const details = [
    remaining !== undefined ? `remaining=${remaining}` : undefined,
    reset !== undefined ? `reset=${reset}` : undefined,
  ].filter(Boolean);

  failure(
    details.length > 0
      ? `GitHub search API rate limit or validation error (HTTP ${error.status}; ${details.join(", ")}).`
      : `GitHub search API error (HTTP ${error.status}).`,
  );
}

function readHeader(headers: Record<string, unknown>, name: string): string | undefined {
  const value = headers[name];

  if (typeof value === "string" && value.length > 0) {
    return value;
  }

  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }

  return undefined;
}

function mapGithubWatchItems(items: GithubListItem[]): IssueCandidate[] {
  return items
    .filter((item) => !item.pull_request)
    .map((item) => ({
      id: String(item.number),
      title: typeof item.title === "string" ? item.title : `GitHub issue ${item.number}`,
      url: typeof item.html_url === "string" ? item.html_url : undefined,
    }));
}
