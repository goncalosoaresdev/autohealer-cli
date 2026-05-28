import type { Issue } from "../../core/issue.js";
import type { IssueCandidate, IssueProviderClient, WatchListOptions } from "../types.js";
import { DiscordApiClient } from "./discord-api.js";

type Fetch = typeof fetch;

const MAX_MESSAGES = 50;
const MAX_MESSAGE_CHARS = 4000;

export type DiscordForumProviderOptions = {
  botToken: string;
  guildId: string;
  forumChannelId: string;
  runTag?: string;
  fetch?: Fetch;
};

export type DiscordThreadSummary = {
  id: string;
  title: string;
  url: string;
};

type DiscordForumTag = {
  id: string;
  name: string;
};

type DiscordChannel = {
  id?: unknown;
  parent_id?: unknown;
  name?: unknown;
  applied_tags?: unknown;
  available_tags?: unknown;
  thread_metadata?: unknown;
};

type DiscordThreadMetadata = {
  archived?: unknown;
  locked?: unknown;
};

type DiscordMessage = {
  id?: unknown;
  content?: unknown;
  timestamp?: unknown;
  author?: unknown;
};

type DiscordAuthor = {
  id?: unknown;
  username?: unknown;
};

type ActiveThreadsResponse = {
  threads?: unknown;
};

export class DiscordForumProvider implements IssueProviderClient {
  private readonly api: DiscordApiClient;
  private readonly guildId: string;
  private readonly forumChannelId: string;
  private readonly runTagName: string;
  private runTagId: string | undefined;

  constructor(options: DiscordForumProviderOptions) {
    this.api = new DiscordApiClient({
      botToken: options.botToken,
      fetch: options.fetch,
    });
    this.guildId = options.guildId;
    this.forumChannelId = options.forumChannelId;
    this.runTagName = options.runTag ?? "autohealer";
  }

  async listWatchCandidates(options: WatchListOptions): Promise<IssueCandidate[]> {
    const threads = await this.listTaggedThreads({ limit: options.limit });

    return threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      url: thread.url,
    }));
  }

  async listTaggedThreads(options?: { limit?: number }): Promise<DiscordThreadSummary[]> {
    const limit = options?.limit ?? 10;
    const runTagId = await this.resolveRunTagId();
    const response = await this.api.get<ActiveThreadsResponse>(`/guilds/${this.guildId}/threads/active`);
    const threads = Array.isArray(response.threads) ? response.threads : [];

    const summaries: DiscordThreadSummary[] = [];

    for (const thread of threads) {
      if (!isRecord(thread)) {
        continue;
      }

      const channel = thread as DiscordChannel;
      const threadId = stringValue(channel.id);

      if (!threadId || stringValue(channel.parent_id) !== this.forumChannelId) {
        continue;
      }

      const appliedTags = tagIds(channel.applied_tags);

      if (!appliedTags.includes(runTagId)) {
        continue;
      }

      summaries.push({
        id: threadId,
        title: stringValue(channel.name) ?? `Discord thread ${threadId}`,
        url: buildThreadUrl(this.guildId, this.forumChannelId, threadId),
      });

      if (summaries.length >= limit) {
        break;
      }
    }

    return summaries;
  }

  async fetchIssue(threadId: string): Promise<Issue> {
    const runTagId = await this.resolveRunTagId();
    const [thread, messages] = await Promise.all([
      this.api.get<DiscordChannel>(`/channels/${threadId}`),
      this.api.get<DiscordMessage[]>(`/channels/${threadId}/messages?limit=${MAX_MESSAGES}`),
    ]);

    const parentId = stringValue(thread.parent_id);

    if (parentId !== this.forumChannelId) {
      throw new Error(
        `Discord thread ${threadId} does not belong to configured forum channel ${this.forumChannelId}.`,
      );
    }

    const appliedTags = tagIds(thread.applied_tags);
    const runTagApplied = appliedTags.includes(runTagId);
    const threadMetadata = isRecord(thread.thread_metadata)
      ? (thread.thread_metadata as DiscordThreadMetadata)
      : undefined;
    const conversationMarkdown = renderConversation(messages);
    const title = stringValue(thread.name) ?? `Discord thread ${threadId}`;

    return {
      id: threadId,
      provider: "discord",
      title,
      url: buildThreadUrl(this.guildId, this.forumChannelId, threadId),
      status: threadMetadata?.archived === true ? "archived" : "open",
      metadata: {
        guildId: this.guildId,
        forumChannelId: this.forumChannelId,
        runTag: this.runTagName,
        runTagApplied,
        appliedTagIds: appliedTags,
        locked: threadMetadata?.locked === true,
        messageCount: Array.isArray(messages) ? messages.length : 0,
        conversationMarkdown,
      },
    };
  }

  async sendThreadMessage(threadId: string, content: string): Promise<void> {
    await this.api.postJson(`/channels/${threadId}/messages`, {
      content,
    });
  }

  private async resolveRunTagId(): Promise<string> {
    if (this.runTagId) {
      return this.runTagId;
    }

    const forum = await this.api.get<DiscordChannel>(`/channels/${this.forumChannelId}`);
    const availableTags = parseForumTags(forum.available_tags);
    const match = availableTags.find((tag) => tag.name.toLowerCase() === this.runTagName.toLowerCase());

    if (!match) {
      throw new Error(
        [
          `Discord forum tag "${this.runTagName}" was not found on channel ${this.forumChannelId}.`,
          "Create the tag in your forum channel settings before running Autohealer.",
        ].join(" "),
      );
    }

    this.runTagId = match.id;
    return match.id;
  }
}

export function buildThreadUrl(guildId: string, forumChannelId: string, threadId: string): string {
  return `https://discord.com/channels/${guildId}/${forumChannelId}/${threadId}`;
}

function renderConversation(messages: DiscordMessage[]): string {
  if (!Array.isArray(messages) || messages.length === 0) {
    return "_No messages in this thread._";
  }

  const ordered = [...messages].reverse();
  const sections: string[] = [];

  for (const message of ordered) {
    if (!isRecord(message)) {
      continue;
    }

    const author = isRecord(message.author) ? (message.author as DiscordAuthor) : undefined;
    const username = stringValue(author?.username) ?? "unknown";
    const timestamp = stringValue(message.timestamp) ?? "unknown-time";
    const content = truncate(stringValue(message.content) ?? "", MAX_MESSAGE_CHARS);

    sections.push(`### ${username} (${timestamp})`, "", content || "_empty message_", "");
  }

  return sections.join("\n").trim();
}

function parseForumTags(value: unknown): DiscordForumTag[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const tags: DiscordForumTag[] = [];

  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }

    const id = stringValue(item.id);
    const name = stringValue(item.name);

    if (id && name) {
      tags.push({ id, name });
    }
  }

  return tags;
}

function tagIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((tag): tag is string => typeof tag === "string" && tag.length > 0);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }

  return `${value.slice(0, max - 3)}...`;
}
