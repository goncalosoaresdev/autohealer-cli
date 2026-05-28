import { checkGithubRepo } from "../../doctor/api-checks.js";
import type { RepoProviderDefinition } from "../types.js";
import { GithubClient } from "./github-client.js";

export const githubRepoProviderDefinition: RepoProviderDefinition = {
  id: "github",
  displayName: "GitHub",
  missingCredentialMessage:
    "GitHub token missing. Set GITHUB_TOKEN in .env or configure repo.token for this workflow.",

  resolveCredential(repo, defaults) {
    if (repo.provider !== "github") {
      return undefined;
    }

    const token = repo.token ?? defaults.github_token;

    if (!token) {
      return undefined;
    }

    return { token };
  },

  collectRunSecrets(repo, defaults) {
    const credentials = this.resolveCredential(repo, defaults);

    return credentials ? [credentials.token] : [];
  },

  createPullRequestClient() {
    return new GithubClient();
  },

  doctorCheck(input) {
    if (input.repo.provider !== "github") {
      throw new Error("GitHub repo provider definition received a non-GitHub repo config.");
    }

    const token = input.repo.token ?? input.defaults.github_token;

    if (!token) {
      return Promise.resolve({
        ok: false,
        message: this.missingCredentialMessage,
      });
    }

    return checkGithubRepo({
      token,
      repo: input.repo.name,
      fetch: input.fetch,
    });
  },
};
