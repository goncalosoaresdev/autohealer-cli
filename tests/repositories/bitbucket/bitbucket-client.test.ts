import { afterEach, describe, expect, it, vi } from "vitest";
import type { Issue } from "../../../src/core/issue.js";
import { BitbucketClient } from "../../../src/repositories/bitbucket/bitbucket-client.js";

const issue: Issue = {
  id: "123",
  provider: "sentry",
  title: "Null pointer",
  url: "https://sentry.io/issues/123",
  metadata: {},
};

describe("BitbucketClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a draft pull request via the Bitbucket REST API", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(init?.headers).toMatchObject({
        Authorization: expect.stringMatching(/^Basic /),
      });

      const body = JSON.parse(String(init?.body)) as { draft?: boolean; destination?: { branch?: { name?: string } } };

      expect(body.draft).toBe(true);
      expect(body.destination?.branch?.name).toBe("main");

      return {
        ok: true,
        json: async () => ({
          id: 7,
          links: {
            html: {
              href: "https://bitbucket.org/acme/api/pull-requests/7",
            },
          },
        }),
      };
    });

    vi.stubGlobal("fetch", fetchMock);

    const client = new BitbucketClient();
    const result = await client.createDraftPullRequest({
      token: "bb-secret",
      username: "bb-user",
      repoName: "acme/api",
      baseBranch: "main",
      headBranch: "autohealer/backend/123/builder-1",
      issue,
      candidate: {
        agentName: "builder",
        instance: 1,
        workspacePath: "/tmp/workspace",
        branchName: "autohealer/backend/123/builder-1",
        exitCode: 0,
        hasChanges: true,
        validationPassed: true,
        diff: "diff",
        completedOrder: 1,
      },
      reviewDecisions: [],
    });

    expect(result).toEqual({
      number: 7,
      url: "https://bitbucket.org/acme/api/pull-requests/7",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.bitbucket.org/2.0/repositories/acme/api/pullrequests",
      expect.any(Object),
    );
  });
});
