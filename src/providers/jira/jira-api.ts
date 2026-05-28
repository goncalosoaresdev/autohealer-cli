type Fetch = typeof fetch;

export type JiraApiOptions = {
  site: string;
  email: string;
  token: string;
  fetch?: Fetch;
};

export class JiraApiClient {
  private readonly baseUrl: string;
  private readonly authorization: string;
  private readonly fetchImpl: Fetch;

  constructor(options: JiraApiOptions) {
    this.baseUrl = `https://${normalizeSite(options.site)}.atlassian.net/rest/api/3`;
    this.authorization = `Basic ${Buffer.from(`${options.email}:${options.token}`, "utf8").toString("base64")}`;
    this.fetchImpl = options.fetch ?? fetch;
  }

  async getIssue(issueKey: string, fields: string[]): Promise<unknown> {
    const url = new URL(`${this.baseUrl}/issue/${encodeURIComponent(issueKey)}`);
    url.searchParams.set("fields", fields.join(","));

    return this.fetchJson(url.toString());
  }

  async searchJql(input: {
    jql: string;
    maxResults: number;
    fields: string[];
    nextPageToken?: string;
  }): Promise<JiraJqlSearchResponse> {
    const url = new URL(`${this.baseUrl}/search/jql`);
    url.searchParams.set("jql", input.jql);
    url.searchParams.set("maxResults", String(input.maxResults));
    url.searchParams.set("fields", input.fields.join(","));

    if (input.nextPageToken) {
      url.searchParams.set("nextPageToken", input.nextPageToken);
    }

    return this.fetchJson<JiraJqlSearchResponse>(url.toString());
  }

  async addComment(issueKey: string, body: Record<string, unknown>): Promise<void> {
    await this.fetchJson(`${this.baseUrl}/issue/${encodeURIComponent(issueKey)}/comment`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  }

  async getProject(projectKey: string): Promise<unknown> {
    return this.fetchJson(`${this.baseUrl}/project/${encodeURIComponent(projectKey)}`);
  }

  private async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await this.fetchImpl(url, {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: this.authorization,
        ...(init?.headers ?? {}),
      },
    });

    if (!response.ok) {
      throw new Error(await jiraErrorMessage(response));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();

    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }
}

export type JiraJqlSearchResponse = {
  issues?: unknown;
  nextPageToken?: unknown;
};

function normalizeSite(site: string): string {
  return site
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\.atlassian\.net.*$/i, "")
    .replace(/\/+$/g, "");
}

async function jiraErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      errorMessages?: unknown;
      errors?: unknown;
    };
    const messages = Array.isArray(body.errorMessages)
      ? body.errorMessages.filter((message): message is string => typeof message === "string")
      : [];

    if (messages.length > 0) {
      return `Jira API request failed with HTTP ${response.status}: ${messages.join(" ")}`;
    }
  } catch {
    // Fall through to status-only detail.
  }

  if (response.status === 401) {
    return "Jira token or email was rejected. Check JIRA_EMAIL and JIRA_TOKEN.";
  }

  if (response.status === 403) {
    return "Jira token does not have permission for this resource.";
  }

  if (response.status === 404) {
    return "Jira issue or project was not found or is inaccessible.";
  }

  return `Jira API request failed with HTTP ${response.status}.`;
}
