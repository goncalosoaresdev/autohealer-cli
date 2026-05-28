import { describe, expect, it, vi } from "vitest";
import { listGithubIssueWatchCandidates } from "../../../src/providers/github-issues/list-watch-candidates.js";

describe("listGithubIssueWatchCandidates", () => {
  it("falls back to issues list API when search is rate limited", async () => {
    const searchIssuesAndPullRequests = vi.fn(async () => {
      const error = new Error("rate limit") as Error & {
        status: number;
        response: { headers: Record<string, string> };
      };
      error.status = 403;
      error.response = {
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": "1700000000",
        },
      };
      throw error;
    });
    const listForRepo = vi.fn(async () => ({
      data: [
        {
          number: 7,
          title: "Fallback issue",
          html_url: "https://github.com/my-org/backend-api/issues/7",
        },
      ],
    }));

    const candidates = await listGithubIssueWatchCandidates({
      octokit: {
        rest: {
          search: { issuesAndPullRequests: searchIssuesAndPullRequests },
          issues: { listForRepo },
        },
      } as never,
      owner: "my-org",
      repo: "backend-api",
      runLabel: "autohealer",
      query: "repo:my-org/backend-api is:issue is:open label:autohealer",
      limit: 5,
    });

    expect(searchIssuesAndPullRequests).toHaveBeenCalledOnce();
    expect(listForRepo).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: "my-org",
        repo: "backend-api",
        labels: "autohealer",
        state: "open",
      }),
    );
    expect(candidates).toEqual([
      {
        id: "7",
        title: "Fallback issue",
        url: "https://github.com/my-org/backend-api/issues/7",
      },
    ]);
  });

  it("rethrows search validation errors instead of falling back", async () => {
    const searchIssuesAndPullRequests = vi.fn(async () => {
      const error = new Error("validation failed") as Error & { status: number };
      error.status = 422;
      throw error;
    });
    const listForRepo = vi.fn();

    await expect(
      listGithubIssueWatchCandidates({
        octokit: {
          rest: {
            search: { issuesAndPullRequests: searchIssuesAndPullRequests },
            issues: { listForRepo },
          },
        } as never,
        owner: "my-org",
        repo: "backend-api",
        runLabel: "autohealer",
        query: "invalid:query",
        limit: 5,
      }),
    ).rejects.toThrow("validation failed");

    expect(listForRepo).not.toHaveBeenCalled();
  });
});
