import { describe, expect, it, vi } from "vitest";
import { JiraProvider } from "../../../src/providers/jira/jira-provider.js";

describe("JiraProvider", () => {
  it("fetches and normalizes a Jira issue", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/issue/BACKEND-42")) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              key: "BACKEND-42",
              fields: {
                summary: "Checkout fails",
                status: { name: "To Do" },
                labels: ["autohealer"],
                description: {
                  type: "doc",
                  version: 1,
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Error in src/app.ts:12" }],
                    },
                  ],
                },
                comment: {
                  comments: [],
                },
              },
            }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const provider = new JiraProvider({
      site: "mycompany",
      project: "BACKEND",
      email: "user@example.com",
      token: "secret-token",
      runLabel: "autohealer",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const issue = await provider.fetchIssue("BACKEND-42");

    expect(issue).toMatchObject({
      id: "BACKEND-42",
      provider: "jira",
      title: "Checkout fails",
      url: "https://mycompany.atlassian.net/browse/BACKEND-42",
      status: "To Do",
      project: "BACKEND",
    });
    expect(issue.metadata.runLabelApplied).toBe(true);
    expect(issue.metadata.conversationMarkdown).toContain("src/app.ts");
    expect(JSON.stringify(issue)).not.toContain("secret-token");
  });

  it("lists watch candidates from JQL search", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/search/jql")) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              issues: [
                {
                  key: "BACKEND-99",
                  fields: {
                    summary: "Payment timeout",
                  },
                },
              ],
            }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const provider = new JiraProvider({
      site: "mycompany",
      project: "BACKEND",
      email: "user@example.com",
      token: "secret-token",
      runLabel: "autohealer",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const candidates = await provider.listWatchCandidates({
      limit: 5,
      query: 'project = BACKEND AND labels = "autohealer"',
    });

    expect(candidates).toEqual([
      {
        id: "BACKEND-99",
        title: "Payment timeout",
        url: "https://mycompany.atlassian.net/browse/BACKEND-99",
      },
    ]);
  });
});
