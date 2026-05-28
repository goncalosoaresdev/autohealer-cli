import type { AutohealerConfig, WorkflowConfig } from "../config/schema.js";
import type { Issue } from "../core/issue.js";
import type { DoctorCheckResult } from "../doctor/api-checks.js";
import type { PatchCandidate } from "../review/patch-selection.js";
import type { ReviewDecision } from "../review/review-decision.js";

export type RepoProvider = WorkflowConfig["repo"]["provider"];

export type ParsedRepository = {
  provider: RepoProvider;
  owner: string;
  name: string;
  fullName: string;
};

export type RepoGitAuth = {
  provider: RepoProvider;
  token: string;
  username?: string;
};

export type ResolvedRepoCredentials = {
  token: string;
  username?: string;
};

export type CreatePullRequestInput = {
  token: string;
  username?: string;
  repoName: string;
  baseBranch: string;
  headBranch: string;
  issue: Issue;
  candidate: PatchCandidate;
  reviewDecisions: ReviewDecision[];
};

export type PullRequestResult = {
  number: number;
  url: string;
};

export interface PullRequestClient {
  createDraftPullRequest(input: CreatePullRequestInput): Promise<PullRequestResult>;
}

export type RepoProviderDoctorInput = {
  repo: WorkflowConfig["repo"];
  defaults: AutohealerConfig["defaults"];
  fetch?: typeof fetch;
};

export type RepoProviderDefinition = {
  readonly id: RepoProvider;
  readonly displayName: string;
  resolveCredential(repo: WorkflowConfig["repo"], defaults: AutohealerConfig["defaults"]): ResolvedRepoCredentials | undefined;
  missingCredentialMessage: string;
  collectRunSecrets(repo: WorkflowConfig["repo"], defaults: AutohealerConfig["defaults"]): string[];
  createPullRequestClient(): PullRequestClient;
  doctorCheck(input: RepoProviderDoctorInput): Promise<DoctorCheckResult>;
};
