import type { IssueProvider } from "../core/issue.js";
import { discordIssueProviderDefinition } from "./discord/definition.js";
import { githubIssuesProviderDefinition } from "./github-issues/definition.js";
import { jiraIssueProviderDefinition } from "./jira/definition.js";
import { sentryIssueProviderDefinition } from "./sentry/definition.js";
import type { IssueProviderDefinition } from "./types.js";

const ISSUE_PROVIDER_DEFINITIONS: Record<IssueProvider, IssueProviderDefinition> = {
  sentry: sentryIssueProviderDefinition,
  discord: discordIssueProviderDefinition,
  jira: jiraIssueProviderDefinition,
  github: githubIssuesProviderDefinition,
};

export function getIssueProviderDefinition(provider: IssueProvider): IssueProviderDefinition {
  return ISSUE_PROVIDER_DEFINITIONS[provider];
}

export function listIssueProviderDefinitions(): IssueProviderDefinition[] {
  return Object.values(ISSUE_PROVIDER_DEFINITIONS);
}
