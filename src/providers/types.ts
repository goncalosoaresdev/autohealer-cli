import type { AutohealerConfig, IssueConfig } from "../config/schema.js";
import type { Issue, IssueProvider } from "../core/issue.js";
import type { DoctorCheckResult } from "../doctor/api-checks.js";
import type { RunFailureNotice } from "../notifications/messages.js";

export type IssueCandidate = {
  id: string;
  title: string;
  url?: string;
};

export type WatchListOptions = {
  limit: number;
  query?: string;
};

export type CliWatchOverrides = {
  interval?: string;
  limit?: string;
  query?: string;
};

export type ResolvedWatchOptions = {
  intervalSeconds: number;
  limit: number;
  inProgressStaleMinutes: number;
  query?: string;
};

export type ParsedIssueReference = {
  provider: IssueProvider;
  id: string;
  original: string;
};

export interface IssueProviderClient {
  fetchIssue(id: string): Promise<Issue>;
  listWatchCandidates(options: WatchListOptions): Promise<IssueCandidate[]>;
  sendThreadMessage?(threadId: string, content: string): Promise<void>;
}

export interface IssueRunFollowUp {
  onRunStarted(issue: Issue): Promise<void>;
  onRunFailed(issue: Issue, notice: RunFailureNotice, secrets: string[]): Promise<void>;
  onPullRequestCreated(issue: Issue, pullRequestUrl: string): Promise<void>;
}

export type IssueProviderDoctorInput = {
  issue: IssueConfig;
  defaults: AutohealerConfig["defaults"];
  fetch?: typeof fetch;
};

export type IssueProviderDefinition = {
  readonly id: IssueProvider;
  readonly timerLabel: string;
  readonly supportsWatchQuery: boolean;
  parseReference(issue: IssueConfig, reference: string): string;
  resolveCredential(issue: IssueConfig, defaults: AutohealerConfig["defaults"]): string | undefined;
  missingCredentialMessage: string;
  createClient(
    issue: IssueConfig,
    credential: string,
    context: { defaults: AutohealerConfig["defaults"] },
  ): IssueProviderClient;
  resolveWatchOptions(issue: IssueConfig, cli: CliWatchOverrides): ResolvedWatchOptions;
  validateFetchedIssue?(input: {
    issue: Issue;
    issueConfig: IssueConfig;
    force?: boolean;
  }): void;
  watchStatusMessage(issue: IssueConfig, watchOptions: ResolvedWatchOptions): string;
  doctorCheck?(input: IssueProviderDoctorInput): Promise<DoctorCheckResult>;
  collectRunSecrets?(issue: IssueConfig, defaults: AutohealerConfig["defaults"]): string[];
  createRunFollowUp?(
    client: IssueProviderClient,
    issue: IssueConfig,
  ): IssueRunFollowUp | undefined;
};
