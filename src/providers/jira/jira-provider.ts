import type { Issue } from "../../core/issue.js";
import type { IssueCandidate, IssueProviderClient, WatchListOptions } from "../types.js";
import { adfToMarkdown, markdownToAdfDocument } from "./adf.js";
import { JiraApiClient } from "./jira-api.js";

type Fetch = typeof fetch;

export type JiraProviderOptions = {
  site: string;
  project: string;
  email: string;
  token: string;
  runLabel: string;
  stacktraceField?: string;
  fetch?: Fetch;
};

const WATCH_FIELDS = ["summary", "status", "labels"];
const ISSUE_FIELDS = ["summary", "status", "labels", "priority", "description", "comment"];

export class JiraProvider implements IssueProviderClient {
  private readonly api: JiraApiClient;
  private readonly site: string;
  private readonly project: string;
  private readonly runLabel: string;
  private readonly stacktraceField?: string;

  constructor(options: JiraProviderOptions) {
    this.site = options.site;
    this.project = options.project;
    this.runLabel = options.runLabel;
    this.stacktraceField = options.stacktraceField;
    this.api = new JiraApiClient({
      site: options.site,
      email: options.email,
      token: options.token,
      fetch: options.fetch,
    });
  }

  async listWatchCandidates(options: WatchListOptions): Promise<IssueCandidate[]> {
    const issues = await this.searchIssues({
      jql: options.query ?? "",
      limit: options.limit,
    });

    return issues.map((issue) => ({
      id: issue.key,
      title: issue.title,
      url: issue.url,
    }));
  }

  async fetchIssue(issueKey: string): Promise<Issue> {
    const fields = this.stacktraceField ? [...ISSUE_FIELDS, this.stacktraceField] : ISSUE_FIELDS;
    const response = (await this.api.getIssue(issueKey, fields)) as JiraIssueResponse;
    const fieldsObject = isRecord(response.fields) ? response.fields : {};
    const key = stringValue(response.key) ?? issueKey.toUpperCase();
    const title = stringValue(fieldsObject.summary) ?? `Jira issue ${key}`;
    const labels = readStringArray(fieldsObject.labels);
    const descriptionMarkdown = adfToMarkdown(fieldsObject.description);
    const commentMarkdown = renderCommentsMarkdown(fieldsObject.comment);
    const stacktrace = readStacktrace(fieldsObject, this.stacktraceField);
    const conversationParts = [descriptionMarkdown, commentMarkdown].filter(Boolean);

    return {
      id: key,
      provider: "jira",
      title,
      url: issueBrowseUrl(this.site, key),
      status: readStatusName(fieldsObject.status),
      project: this.project,
      stacktrace,
      metadata: {
        labels,
        runLabelApplied: labels.some((label) => label.toLowerCase() === this.runLabel.toLowerCase()),
        priority: readPriorityName(fieldsObject.priority),
        conversationMarkdown: conversationParts.length > 0 ? conversationParts.join("\n") : undefined,
      },
    };
  }

  async addComment(issueKey: string, markdown: string): Promise<void> {
    await this.api.addComment(issueKey, markdownToAdfDocument(markdown));
  }

  private async searchIssues(input: { jql: string; limit: number }): Promise<JiraIssueSummary[]> {
    const summaries: JiraIssueSummary[] = [];
    let nextPageToken: string | undefined;

    do {
      const response = await this.api.searchJql({
        jql: input.jql,
        maxResults: Math.min(input.limit - summaries.length, 50),
        fields: WATCH_FIELDS,
        nextPageToken,
      });

      const issues = Array.isArray(response.issues) ? response.issues : [];

      for (const issue of issues) {
        const summary = normalizeIssueSummary(issue, this.site);

        if (summary) {
          summaries.push(summary);
        }

        if (summaries.length >= input.limit) {
          return summaries;
        }
      }

      nextPageToken = typeof response.nextPageToken === "string" ? response.nextPageToken : undefined;
    } while (nextPageToken && summaries.length < input.limit);

    return summaries;
  }
}

type JiraIssueSummary = {
  key: string;
  title: string;
  url: string;
};

type JiraIssueResponse = {
  key?: unknown;
  fields?: unknown;
};

function normalizeIssueSummary(issue: unknown, site: string): JiraIssueSummary | null {
  if (!isRecord(issue)) {
    return null;
  }

  const key = stringValue(issue.key);

  if (!key) {
    return null;
  }

  const fields = isRecord(issue.fields) ? issue.fields : {};
  const title = stringValue(fields.summary) ?? `Jira issue ${key}`;

  return {
    key: key.toUpperCase(),
    title,
    url: issueBrowseUrl(site, key),
  };
}

function issueBrowseUrl(site: string, issueKey: string): string {
  const normalizedSite = site
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\.atlassian\.net.*$/i, "");

  return `https://${normalizedSite}.atlassian.net/browse/${issueKey}`;
}

function renderCommentsMarkdown(commentField: unknown): string | undefined {
  if (!isRecord(commentField) || !Array.isArray(commentField.comments)) {
    return undefined;
  }

  const blocks: string[] = [];

  for (const comment of commentField.comments) {
    if (!isRecord(comment)) {
      continue;
    }

    const author =
      isRecord(comment.author) && typeof comment.author.displayName === "string"
        ? comment.author.displayName
        : "Unknown";
    const created = typeof comment.created === "string" ? comment.created : "";
    const body = adfToMarkdown(comment.body);

    if (!body) {
      continue;
    }

    blocks.push(`**${author}** (${created}):\n\n${body.trim()}`);
  }

  if (blocks.length === 0) {
    return undefined;
  }

  return blocks.join("\n\n");
}

function readStacktrace(fields: Record<string, unknown>, stacktraceField?: string): string | undefined {
  if (!stacktraceField) {
    return undefined;
  }

  const value = fields[stacktraceField];

  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  return adfToMarkdown(value)?.trim();
}

function readStatusName(status: unknown): string | undefined {
  if (!isRecord(status)) {
    return undefined;
  }

  return stringValue(status.name);
}

function readPriorityName(priority: unknown): string | undefined {
  if (!isRecord(priority)) {
    return undefined;
  }

  return stringValue(priority.name);
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === "string");
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
