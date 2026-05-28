import type { AutohealerConfig, WorkflowConfig } from "../config/schema.js";
import { getRepoProviderDefinition } from "./registry.js";
import type { RepoGitAuth, RepoProvider, ResolvedRepoCredentials } from "./types.js";

export class MissingRepoCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingRepoCredentialError";
  }
}

export function resolveRepoCredentials(
  repo: WorkflowConfig["repo"],
  defaults: AutohealerConfig["defaults"],
): ResolvedRepoCredentials | undefined {
  return getRepoProviderDefinition(repo.provider).resolveCredential(repo, defaults);
}

export function requireRepoCredentials(
  repo: WorkflowConfig["repo"],
  defaults: AutohealerConfig["defaults"],
): ResolvedRepoCredentials {
  const credentials = resolveRepoCredentials(repo, defaults);

  if (!credentials) {
    throw new MissingRepoCredentialError(getRepoProviderDefinition(repo.provider).missingCredentialMessage);
  }

  return credentials;
}

export function toRepoGitAuth(repo: WorkflowConfig["repo"], credentials: ResolvedRepoCredentials): RepoGitAuth {
  return {
    provider: repo.provider,
    token: credentials.token,
    username: credentials.username,
  };
}

export function collectRepoRunSecrets(
  repo: WorkflowConfig["repo"],
  defaults: AutohealerConfig["defaults"],
): string[] {
  return getRepoProviderDefinition(repo.provider).collectRunSecrets(repo, defaults);
}

export async function checkRepoProvider(
  repo: WorkflowConfig["repo"],
  defaults: AutohealerConfig["defaults"],
  fetchImpl?: typeof fetch,
): Promise<Awaited<ReturnType<ReturnType<typeof getRepoProviderDefinition>["doctorCheck"]>>> {
  return getRepoProviderDefinition(repo.provider).doctorCheck({
    repo,
    defaults,
    fetch: fetchImpl,
  });
}

export function createPullRequestClient(provider: RepoProvider) {
  return getRepoProviderDefinition(provider).createPullRequestClient();
}

export function repoCredentialEnvHint(provider: RepoProvider): string {
  if (provider === "bitbucket") {
    return "Set BITBUCKET_TOKEN in .env or configure repo.token for this workflow.";
  }

  return "Set GITHUB_TOKEN in .env or configure repo.token for this workflow.";
}
