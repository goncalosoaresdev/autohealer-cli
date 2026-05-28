import type { Issue } from "../../core/issue.js";
import type { RunFailureNotice } from "../../notifications/messages.js";
import type { IssueRunFollowUp } from "../types.js";
import {
  formatGithubIssuePullRequestMessage,
  formatGithubIssueRunFailedMessage,
  formatGithubIssueRunStartedMessage,
} from "./comment-messages.js";
import type { GithubIssuesProvider } from "./github-issues-provider.js";

export class GithubIssueRunFollowUp implements IssueRunFollowUp {
  private readonly provider: GithubIssuesProvider;

  constructor(provider: GithubIssuesProvider) {
    this.provider = provider;
  }

  async onRunStarted(issue: Issue): Promise<void> {
    await this.provider.addComment(issue.id, formatGithubIssueRunStartedMessage());
  }

  async onRunFailed(issue: Issue, notice: RunFailureNotice, secrets: string[]): Promise<void> {
    await this.provider.addComment(issue.id, formatGithubIssueRunFailedMessage(notice, secrets));
  }

  async onPullRequestCreated(issue: Issue, pullRequestUrl: string): Promise<void> {
    await this.provider.addComment(issue.id, formatGithubIssuePullRequestMessage(pullRequestUrl));
  }
}
