import { bitbucketRepoProviderDefinition } from "./bitbucket/definition.js";
import { githubRepoProviderDefinition } from "./github/definition.js";
import type { RepoProvider, RepoProviderDefinition } from "./types.js";

const REPO_PROVIDER_DEFINITIONS: Record<RepoProvider, RepoProviderDefinition> = {
  github: githubRepoProviderDefinition,
  bitbucket: bitbucketRepoProviderDefinition,
};

export function getRepoProviderDefinition(provider: RepoProvider): RepoProviderDefinition {
  return REPO_PROVIDER_DEFINITIONS[provider];
}

export function listRepoProviderDefinitions(): RepoProviderDefinition[] {
  return Object.values(REPO_PROVIDER_DEFINITIONS);
}
