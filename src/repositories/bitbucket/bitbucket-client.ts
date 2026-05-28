import { buildPullRequestBody } from "../pr-body.js";
import { parseRepository } from "../repository.js";
import type { CreatePullRequestInput, PullRequestClient, PullRequestResult } from "../types.js";
import { buildBitbucketApiAuthorization } from "./api-auth.js";

export class BitbucketClient implements PullRequestClient {
  async createDraftPullRequest(input: CreatePullRequestInput): Promise<PullRequestResult> {
    const repo = parseRepository("bitbucket", input.repoName);
    const response = await fetch(
      `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/pullrequests`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: buildBitbucketApiAuthorization(input.token, input.username),
        },
        body: JSON.stringify({
          title: `[autohealer] Fix ${input.issue.provider} issue ${input.issue.id}`,
          description: buildPullRequestBody({
            issue: input.issue,
            candidate: input.candidate,
            reviewDecisions: input.reviewDecisions,
          }),
          draft: true,
          source: {
            branch: {
              name: input.headBranch,
            },
          },
          destination: {
            branch: {
              name: input.baseBranch,
            },
          },
        }),
      },
    );

    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw new Error(`Bitbucket pull request creation failed for ${repo.fullName}: ${detail}`);
    }

    const body = (await response.json()) as {
      id?: unknown;
      links?: { html?: { href?: unknown } };
    };
    const url = typeof body.links?.html?.href === "string" ? body.links.html.href : undefined;

    if (!url) {
      throw new Error(`Bitbucket pull request creation returned an unexpected response for ${repo.fullName}.`);
    }

    const number = typeof body.id === "number" ? body.id : Number(body.id);

    return {
      number: Number.isFinite(number) ? number : 0,
      url,
    };
  }
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    const message = typeof body.error?.message === "string" ? body.error.message : undefined;

    if (message) {
      return `HTTP ${response.status}: ${message}`;
    }
  } catch {
    // Fall through to status-only detail.
  }

  return `HTTP ${response.status}`;
}
