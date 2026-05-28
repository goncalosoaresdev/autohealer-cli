import type { Issue } from "../../core/issue.js";
import { createOctokit } from "../../repositories/github/octokit.js";
import type { IssueCandidate, IssueProviderClient, WatchListOptions } from "../types.js";
import { listGithubIssueWatchCandidates } from "./list-watch-candidates.js";
import { buildGithubWatchSearchQuery } from "./search-query.js";
import { parseGithubIssueRepoName } from "./reference.js";

export type GithubIssuesProviderOptions = {
  repoName: string;
  token: string;
  runLabel: string;
};

type GithubIssuePayload = {
  number?: unknown;
  title?: unknown;
  body?: unknown;
  state?: unknown;
  html_url?: unknown;
  labels?: unknown;
  pull_request?: unknown;
};

type GithubCommentPayload = {
  user?: unknown;
  created_at?: unknown;
  body?: unknown;
};

export class GithubIssuesProvider implements IssueProviderClient {
  private readonly owner: string;
  private readonly repo: string;
  private readonly runLabel: string;
  private readonly octokit: ReturnType<typeof createOctokit>;

  constructor(options: GithubIssuesProviderOptions) {
    const parsed = parseGithubIssueRepoName(options.repoName);
    this.owner = parsed.owner;
    this.repo = parsed.repo;
    this.runLabel = options.runLabel;
    this.octokit = createOctokit({
      auth: options.token,
    });
  }

  async listWatchCandidates(options: WatchListOptions): Promise<IssueCandidate[]> {
    const query =
      options.query ??
      buildGithubWatchSearchQuery(`${this.owner}/${this.repo}`, this.runLabel);

    return listGithubIssueWatchCandidates({
      octokit: this.octokit,
      owner: this.owner,
      repo: this.repo,
      runLabel: this.runLabel,
      query,
      limit: options.limit,
    });
  }

  async fetchIssue(issueNumber: string): Promise<Issue> {
    const response = await this.octokit.rest.issues.get({
      owner: this.owner,
      repo: this.repo,
      issue_number: Number.parseInt(issueNumber, 10),
    });
    const issue = response.data as GithubIssuePayload;

    if (issue.pull_request) {
      throw new Error(`GitHub issue #${issueNumber} is a pull request, not an issue.`);
    }

    const comments = await this.octokit.rest.issues.listComments({
      owner: this.owner,
      repo: this.repo,
      issue_number: Number.parseInt(issueNumber, 10),
      per_page: 50,
    });

    const labels = readLabelNames(issue.labels);
    const body = stringValue(issue.body);
    const commentMarkdown = renderCommentsMarkdown(comments.data as GithubCommentPayload[]);
    const conversationParts = [body, commentMarkdown].filter((part): part is string => Boolean(part));

    return {
      id: String(issue.number ?? issueNumber),
      provider: "github",
      title: stringValue(issue.title) ?? `GitHub issue ${issueNumber}`,
      url: stringValue(issue.html_url),
      status: stringValue(issue.state),
      project: `${this.owner}/${this.repo}`,
      stacktrace: body,
      metadata: {
        labels,
        runLabelApplied: labels.some((label) => label.toLowerCase() === this.runLabel.toLowerCase()),
        conversationMarkdown: conversationParts.length > 0 ? conversationParts.join("\n\n") : undefined,
      },
    };
  }

  async addComment(issueNumber: string, body: string): Promise<void> {
    await this.octokit.rest.issues.createComment({
      owner: this.owner,
      repo: this.repo,
      issue_number: Number.parseInt(issueNumber, 10),
      body,
    });
  }
}

function renderCommentsMarkdown(comments: GithubCommentPayload[]): string | undefined {
  const blocks: string[] = [];

  for (const comment of comments) {
    const author =
      isRecord(comment.user) && typeof comment.user.login === "string"
        ? comment.user.login
        : "unknown";
    const createdAt = typeof comment.created_at === "string" ? comment.created_at : "";
    const body = stringValue(comment.body);

    if (!body) {
      continue;
    }

    blocks.push(`**${author}** (${createdAt}):\n\n${body.trim()}`);
  }

  if (blocks.length === 0) {
    return undefined;
  }

  return blocks.join("\n\n");
}

function readLabelNames(labels: unknown): string[] {
  if (!Array.isArray(labels)) {
    return [];
  }

  return labels
    .map((label) => {
      if (!isRecord(label)) {
        return undefined;
      }

      return stringValue(label.name);
    })
    .filter((label): label is string => Boolean(label));
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
