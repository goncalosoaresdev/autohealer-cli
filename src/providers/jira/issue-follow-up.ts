import type { Issue } from "../../core/issue.js";
import type { RunFailureNotice } from "../../notifications/messages.js";
import type { IssueRunFollowUp } from "../types.js";
import type { JiraProvider } from "./jira-provider.js";
import {
  formatJiraPullRequestMessage,
  formatJiraRunFailedMessage,
  formatJiraRunStartedMessage,
} from "./comment-messages.js";

export class JiraIssueRunFollowUp implements IssueRunFollowUp {
  private readonly provider: JiraProvider;

  constructor(provider: JiraProvider) {
    this.provider = provider;
  }

  async onRunStarted(issue: Issue): Promise<void> {
    await this.provider.addComment(issue.id, formatJiraRunStartedMessage());
  }

  async onRunFailed(issue: Issue, notice: RunFailureNotice, secrets: string[]): Promise<void> {
    await this.provider.addComment(issue.id, formatJiraRunFailedMessage(notice, secrets));
  }

  async onPullRequestCreated(issue: Issue, pullRequestUrl: string): Promise<void> {
    await this.provider.addComment(issue.id, formatJiraPullRequestMessage(pullRequestUrl));
  }
}
