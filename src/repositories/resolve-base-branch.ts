import type { WorkflowConfig } from "../config/schema.js";
import type { ResolvedRepoCredentials } from "./types.js";

type Fetch = typeof fetch;

function parseOwnerRepo(repo: string, providerLabel: string): { owner: string; name: string } {
  const [owner, name] = repo.split("/");

  if (!owner || !name) {
    throw new Error(`Invalid ${providerLabel} repository "${repo}". Expected owner/repo format.`);
  }

  return { owner, name };
}

async function fetchGithubDefaultBranch(repoName: string, token: string, fetchImpl: Fetch): Promise<string> {
  const { owner, name } = parseOwnerRepo(repoName, "GitHub");
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as { default_branch?: unknown };

  if (typeof body.default_branch === "string" && body.default_branch.length > 0) {
    return body.default_branch;
  }

  throw new Error("GitHub API response did not include default_branch.");
}

async function fetchBitbucketDefaultBranch(
  repoName: string,
  credentials: ResolvedRepoCredentials,
  fetchImpl: Fetch,
): Promise<string> {
  const { owner, name } = parseOwnerRepo(repoName, "Bitbucket");
  const url = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const authorization = credentials.username
    ? `Basic ${Buffer.from(`${credentials.username}:${credentials.token}`, "utf8").toString("base64")}`
    : `Bearer ${credentials.token}`;
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/json",
      Authorization: authorization,
    },
  });

  if (!response.ok) {
    throw new Error(`Bitbucket API returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as { mainbranch?: { name?: unknown } };
  const branchName = body.mainbranch?.name;

  if (typeof branchName === "string" && branchName.length > 0) {
    return branchName;
  }

  throw new Error("Bitbucket API response did not include mainbranch.name.");
}

/** Configured branch, else provider default from API, else `main`. */
export async function resolveBaseBranch(
  repo: WorkflowConfig["repo"],
  credentials: ResolvedRepoCredentials,
  fetchImpl?: Fetch,
): Promise<string> {
  if (repo.branch) {
    return repo.branch;
  }

  const fetchFn = fetchImpl ?? fetch;

  try {
    if (repo.provider === "github") {
      return await fetchGithubDefaultBranch(repo.name, credentials.token, fetchFn);
    }

    if (repo.provider === "bitbucket") {
      return await fetchBitbucketDefaultBranch(repo.name, credentials, fetchFn);
    }
  } catch {
    return "main";
  }

  return "main";
}
