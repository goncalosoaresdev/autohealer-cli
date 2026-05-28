import type { IssueProvider } from "../core/issue.js";

export function issueFollowUpSideEffectLabel(provider: IssueProvider): string {
  switch (provider) {
    case "discord":
      return "Discord thread reply";
    case "jira":
      return "Jira comment";
    case "github":
      return "GitHub issue comment";
    default:
      return "Issue follow-up";
  }
}
