import { Octokit } from "@octokit/rest";

export type CreateOctokitOptions = {
  auth: string;
  /** Optional GitHub Enterprise Server API root (e.g. https://github.example.com/api/v3). */
  baseUrl?: string;
};

export function createOctokit(options: CreateOctokitOptions): Octokit {
  return new Octokit({
    auth: options.auth,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
  });
}
