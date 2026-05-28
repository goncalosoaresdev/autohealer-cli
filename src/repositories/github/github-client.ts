import { parseGithubRepository } from "../repository.js";
import { createOctokit } from "./octokit.js";
import { buildPullRequestBody } from "../pr-body.js";
import type { CreatePullRequestInput, PullRequestClient, PullRequestResult } from "../types.js";
import { ensurePullRequestLabels } from "./github-labels.js";

export class GithubClient implements PullRequestClient {
  async createDraftPullRequest(input: CreatePullRequestInput): Promise<PullRequestResult> {
    const repo = parseGithubRepository(input.repoName);
    const octokit = createOctokit({
      auth: input.token,
    });
    const response = await octokit.pulls.create({
      owner: repo.owner,
      repo: repo.name,
      title: `[autohealer] Fix ${input.issue.provider} issue ${input.issue.id}`,
      body: buildPullRequestBody({
        issue: input.issue,
        candidate: input.candidate,
        reviewDecisions: input.reviewDecisions,
      }),
      base: input.baseBranch,
      head: input.headBranch,
      draft: true,
    });

    await ensurePullRequestLabels(octokit, repo.owner, repo.name, response.data.number);

    return {
      number: response.data.number,
      url: response.data.html_url,
    };
  }
}
