import type { Issue } from "../../core/issue.js";
import type { IssueCandidate, IssueProviderClient, WatchListOptions } from "../types.js";

type Fetch = typeof fetch;

export type SentryProviderOptions = {
  token: string;
  org: string;
  project: string;
  fetch?: Fetch;
};

type SentryIssueResponse = {
  id?: unknown;
  shortId?: unknown;
  title?: unknown;
  metadata?: unknown;
  permalink?: unknown;
  level?: unknown;
  culprit?: unknown;
  status?: unknown;
  project?: unknown;
};

type SentryEventResponse = {
  entries?: unknown;
};

export type SentryIssueSummary = {
  id: string;
  title: string;
  url?: string;
};

export class SentryProvider implements IssueProviderClient {
  private readonly token: string;
  private readonly org: string;
  private readonly project: string;
  private readonly fetch: Fetch;

  constructor(options: SentryProviderOptions) {
    this.token = options.token;
    this.org = options.org;
    this.project = options.project;
    this.fetch = options.fetch ?? fetch;
  }

  async listWatchCandidates(options: WatchListOptions): Promise<IssueCandidate[]> {
    const issues = await this.listUnresolvedIssues({
      query: options.query,
      limit: options.limit,
    });

    return issues.map((issue) => ({
      id: issue.id,
      title: issue.title,
      url: issue.url,
    }));
  }

  async listUnresolvedIssues(options?: { query?: string; limit?: number }): Promise<SentryIssueSummary[]> {
    const query = options?.query ?? "is:unresolved";
    const limit = options?.limit ?? 10;
    const url = new URL(
      `https://sentry.io/api/0/projects/${encodeURIComponent(this.org)}/${encodeURIComponent(this.project)}/issues/`,
    );
    url.searchParams.set("query", query);
    url.searchParams.set("limit", String(limit));

    const issues = await this.fetchJson<SentryIssueResponse[]>(url.toString());

    if (!Array.isArray(issues)) {
      return [];
    }

    return issues
      .map((issue) => normalizeIssueSummary(issue))
      .filter((issue): issue is SentryIssueSummary => issue !== null);
  }

  async fetchIssue(issueId: string): Promise<Issue> {
    const [issue, stacktrace] = await Promise.all([
      this.fetchJson<SentryIssueResponse>(
        `https://sentry.io/api/0/organizations/${encodeURIComponent(this.org)}/issues/${encodeURIComponent(issueId)}/`,
      ),
      this.fetchLatestStacktrace(issueId),
    ]);
    const metadata = isRecord(issue.metadata) ? issue.metadata : {};
    const project = isRecord(issue.project) && typeof issue.project.slug === "string" ? issue.project.slug : this.project;
    const title = stringValue(issue.title) ?? stringValue(metadata.title) ?? `Sentry issue ${issueId}`;

    return {
      id: stringValue(issue.id) ?? issueId,
      provider: "sentry",
      title,
      url: stringValue(issue.permalink),
      level: stringValue(issue.level),
      culprit: stringValue(issue.culprit),
      status: stringValue(issue.status),
      project,
      stacktrace,
      metadata: {
        ...metadata,
        shortId: stringValue(issue.shortId),
        org: this.org,
        project: this.project,
      },
    };
  }

  private async fetchLatestStacktrace(issueId: string): Promise<string | undefined> {
    try {
      const event = await this.fetchJson<SentryEventResponse>(
        `https://sentry.io/api/0/organizations/${encodeURIComponent(this.org)}/issues/${encodeURIComponent(
          issueId,
        )}/events/latest/`,
      );
      return extractStacktrace(event);
    } catch {
      return undefined;
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const response = await this.fetch(url, {
      headers: {
        Authorization: `Bearer ${this.token}`,
      },
    });

    if (!response.ok) {
      throw new Error(sentryErrorMessage(response.status));
    }

    return (await response.json()) as T;
  }
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function normalizeIssueSummary(issue: SentryIssueResponse): SentryIssueSummary | null {
  const id = stringValue(issue.id);

  if (!id) {
    return null;
  }

  const metadata = isRecord(issue.metadata) ? issue.metadata : {};
  const title = stringValue(issue.title) ?? stringValue(metadata.title) ?? `Sentry issue ${id}`;

  return {
    id,
    title,
    url: stringValue(issue.permalink),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sentryErrorMessage(status: number): string {
  if (status === 401) {
    return "Sentry token was rejected. Check SENTRY_TOKEN and make sure it has access to this organization.";
  }

  if (status === 403) {
    return "Sentry token does not have permission to access this issue. Check the token scopes and project access.";
  }

  if (status === 404) {
    return [
      "Sentry issue was not found or is inaccessible.",
      "Use the numeric issue id from the Sentry issue URL, for example the number in /issues/123456789/.",
      "Also check issue.org, issue.project, and SENTRY_TOKEN access.",
    ].join(" ");
  }

  return `Sentry API request failed with HTTP ${status}.`;
}

function extractStacktrace(event: SentryEventResponse): string | undefined {
  if (!Array.isArray(event.entries)) {
    return undefined;
  }

  const exceptionEntry = event.entries.find((entry): entry is Record<string, unknown> => {
    return isRecord(entry) && entry.type === "exception";
  });

  if (!exceptionEntry || !isRecord(exceptionEntry.data) || !Array.isArray(exceptionEntry.data.values)) {
    return undefined;
  }

  const frames: string[] = [];

  for (const value of exceptionEntry.data.values) {
    if (!isRecord(value) || !isRecord(value.stacktrace) || !Array.isArray(value.stacktrace.frames)) {
      continue;
    }

    for (const frame of value.stacktrace.frames) {
      if (!isRecord(frame)) {
        continue;
      }

      const filename = stringValue(frame.filename) ?? stringValue(frame.absPath) ?? "<unknown>";
      const functionName = stringValue(frame.function) ?? "<anonymous>";
      const lineNumber = typeof frame.lineno === "number" ? `:${frame.lineno}` : "";
      frames.push(`${filename}${lineNumber} in ${functionName}`);
    }
  }

  return frames.length > 0 ? frames.join("\n") : undefined;
}
