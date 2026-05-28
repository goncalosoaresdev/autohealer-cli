import { describe, expect, it, vi } from "vitest";

const { issuesGet, issuesListComments, searchIssuesAndPullRequests } = vi.hoisted(() => ({
  issuesGet: vi.fn(),
  issuesListComments: vi.fn(),
  searchIssuesAndPullRequests: vi.fn(),
}));

vi.mock("@octokit/rest", () => {
  class Octokit {
    rest = {
      issues: {
        get: issuesGet,
        listComments: issuesListComments,
        createComment: vi.fn(),
      },
      search: {
        issuesAndPullRequests: searchIssuesAndPullRequests,
      },
    };
  }

  return { Octokit };
});

const { GithubIssuesProvider } = await import("../../../src/providers/github-issues/github-issues-provider.js");

describe("GithubIssuesProvider", () => {
  it("fetches and normalizes a GitHub issue", async () => {
    issuesGet.mockResolvedValue({
      data: {
        number: 42,
        title: "Checkout fails",
        body: "Error in src/app.ts:12",
        state: "open",
        html_url: "https://github.com/my-org/backend-api/issues/42",
        labels: [{ name: "autohealer" }],
      },
    });
    issuesListComments.mockResolvedValue({
      data: [
        {
          user: { login: "dev" },
          created_at: "2026-01-01T00:00:00Z",
          body: "Still broken",
        },
      ],
    });

    const provider = new GithubIssuesProvider({
      repoName: "my-org/backend-api",
      token: "secret-token",
      runLabel: "autohealer",
    });

    const issue = await provider.fetchIssue("42");

    expect(issue).toMatchObject({
      id: "42",
      provider: "github",
      title: "Checkout fails",
      url: "https://github.com/my-org/backend-api/issues/42",
      status: "open",
      project: "my-org/backend-api",
    });
    expect(issue.metadata.runLabelApplied).toBe(true);
    expect(issue.metadata.conversationMarkdown).toContain("src/app.ts");
    expect(issue.metadata.conversationMarkdown).toContain("Still broken");
  });

  it("lists watch candidates from scoped GitHub search", async () => {
    searchIssuesAndPullRequests.mockResolvedValue({
      data: {
        items: [
          {
            number: 99,
            title: "Payment timeout",
            html_url: "https://github.com/my-org/backend-api/issues/99",
          },
          {
            number: 100,
            title: "Draft PR",
            html_url: "https://github.com/my-org/backend-api/pull/100",
            pull_request: {},
          },
        ],
      },
    });

    const provider = new GithubIssuesProvider({
      repoName: "my-org/backend-api",
      token: "secret-token",
      runLabel: "autohealer",
    });

    const candidates = await provider.listWatchCandidates({
      limit: 5,
      query: "repo:my-org/backend-api is:issue is:open label:autohealer",
    });

    expect(candidates).toEqual([
      {
        id: "99",
        title: "Payment timeout",
        url: "https://github.com/my-org/backend-api/issues/99",
      },
    ]);
  });
});
