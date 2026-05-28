import type { ParsedRepository, RepoProvider } from "./types.js";

export type GithubRepository = ParsedRepository & { provider: "github" };

export function parseRepository(provider: RepoProvider, fullName: string): ParsedRepository {
  const [owner, name] = fullName.split("/");

  if (!owner || !name) {
    throw new Error(`Invalid ${provider} repository "${fullName}". Expected owner/repo format.`);
  }

  return {
    provider,
    owner,
    name,
    fullName,
  };
}

export function parseGithubRepository(fullName: string): GithubRepository {
  return parseRepository("github", fullName) as GithubRepository;
}

export function repositoryCacheName(repo: ParsedRepository): string {
  return `${repo.owner}__${repo.name}.git`;
}

export function repositoryCloneUrl(repo: ParsedRepository): string {
  if (repo.provider === "github") {
    return `https://github.com/${repo.owner}/${repo.name}.git`;
  }

  return `https://bitbucket.org/${repo.owner}/${repo.name}.git`;
}
