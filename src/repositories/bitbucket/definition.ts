import { checkBitbucketRepo } from "../../doctor/api-checks.js";
import type { RepoProviderDefinition } from "../types.js";
import { BitbucketClient } from "./bitbucket-client.js";

export const bitbucketRepoProviderDefinition: RepoProviderDefinition = {
  id: "bitbucket",
  displayName: "Bitbucket",
  missingCredentialMessage:
    "Bitbucket token missing. Set BITBUCKET_TOKEN in .env or configure repo.token for this workflow.",

  resolveCredential(repo, defaults) {
    if (repo.provider !== "bitbucket") {
      return undefined;
    }

    const token = repo.token ?? defaults.bitbucket_token;

    if (!token) {
      return undefined;
    }

    return {
      token,
      username: repo.username ?? defaults.bitbucket_username,
    };
  },

  collectRunSecrets(repo, defaults) {
    const credentials = this.resolveCredential(repo, defaults);

    if (!credentials) {
      return [];
    }

    const secrets = [credentials.token];

    if (credentials.username) {
      secrets.push(credentials.username);
    }

    return secrets;
  },

  createPullRequestClient() {
    return new BitbucketClient();
  },

  doctorCheck(input) {
    if (input.repo.provider !== "bitbucket") {
      throw new Error("Bitbucket repo provider definition received a non-Bitbucket repo config.");
    }

    const token = input.repo.token ?? input.defaults.bitbucket_token;

    if (!token) {
      return Promise.resolve({
        ok: false,
        message: this.missingCredentialMessage,
      });
    }

    return checkBitbucketRepo({
      token,
      username: input.repo.username ?? input.defaults.bitbucket_username,
      repo: input.repo.name,
      fetch: input.fetch,
    });
  },
};
