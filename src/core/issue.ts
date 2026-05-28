export type IssueProvider = "sentry" | "discord" | "jira" | "github";

export type Issue = {
  id: string;
  provider: IssueProvider;
  title: string;
  url?: string;
  level?: string;
  culprit?: string;
  status?: string;
  project?: string;
  stacktrace?: string;
  metadata: Record<string, unknown>;
};
