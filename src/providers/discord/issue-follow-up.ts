import type { Issue } from "../../core/issue.js";
import type { RunFailureNotice } from "../../notifications/messages.js";
import type { IssueRunFollowUp } from "../types.js";
import { DiscordForumProvider } from "./discord-forum-provider.js";
import {
  formatThreadPullRequestMessage,
  formatThreadRunFailedMessage,
  formatThreadRunStartedMessage,
} from "./thread-messages.js";

export class DiscordIssueRunFollowUp implements IssueRunFollowUp {
  private readonly provider: DiscordForumProvider;

  constructor(provider: DiscordForumProvider) {
    this.provider = provider;
  }

  async onRunStarted(issue: Issue): Promise<void> {
    await this.provider.sendThreadMessage(issue.id, formatThreadRunStartedMessage());
  }

  async onRunFailed(issue: Issue, notice: RunFailureNotice, secrets: string[]): Promise<void> {
    await this.provider.sendThreadMessage(issue.id, formatThreadRunFailedMessage(notice, secrets));
  }

  async onPullRequestCreated(issue: Issue, pullRequestUrl: string): Promise<void> {
    await this.provider.sendThreadMessage(issue.id, formatThreadPullRequestMessage(pullRequestUrl));
  }
}
