import { resolveBaseWatchOptions } from "../../config/watch-options.js";
import { checkDiscordForum } from "../../doctor/api-checks.js";
import { MissingRunTagError } from "../errors.js";
import type { IssueProviderDefinition } from "../types.js";
import { DiscordForumProvider } from "./discord-forum-provider.js";
import { DiscordIssueRunFollowUp } from "./issue-follow-up.js";
import { parseDiscordThreadReference } from "./reference.js";

export const discordIssueProviderDefinition: IssueProviderDefinition = {
  id: "discord",
  timerLabel: "discord",
  supportsWatchQuery: false,
  missingCredentialMessage:
    "Discord bot token missing. Set DISCORD_BOT_TOKEN in .env or configure issue.token for this workflow.",

  parseReference(_issue, reference) {
    return parseDiscordThreadReference(reference);
  },

  resolveCredential(issue, defaults) {
    if (issue.provider !== "discord") {
      return undefined;
    }

    return issue.token ?? defaults.discord_bot_token;
  },

  createClient(issue, credential, _context) {
    if (issue.provider !== "discord") {
      throw new Error("Discord provider definition received a non-Discord issue config.");
    }

    return new DiscordForumProvider({
      botToken: credential,
      guildId: issue.guild_id,
      forumChannelId: issue.forum_channel_id,
      runTag: issue.run_tag ?? "autohealer",
    });
  },

  resolveWatchOptions(issue, cli) {
    if (issue.provider !== "discord") {
      throw new Error("Discord provider definition received a non-Discord issue config.");
    }

    return resolveBaseWatchOptions({
      cli,
      watch: issue.watch,
    });
  },

  validateFetchedIssue({ issue, issueConfig, force }) {
    if (issueConfig.provider !== "discord" || force) {
      return;
    }

    if (issue.metadata.runTagApplied !== true) {
      throw new MissingRunTagError(
        [
          `Discord thread is missing the "${issueConfig.run_tag ?? "autohealer"}" forum tag.`,
          "Add the tag in Discord or pass --force to run anyway.",
        ].join(" "),
      );
    }
  },

  watchStatusMessage(issue) {
    if (issue.provider !== "discord") {
      return "Polling Discord forum...";
    }

    return `Polling Discord forum (${issue.forum_channel_id}) for tag "${issue.run_tag ?? "autohealer"}"...`;
  },

  async doctorCheck({ issue, defaults, fetch }) {
    if (issue.provider !== "discord") {
      throw new Error("Discord provider definition received a non-Discord issue config.");
    }

    const token = issue.token ?? defaults.discord_bot_token;

    if (!token) {
      return {
        ok: false,
        message: "Discord bot token missing",
        detail: "Set DISCORD_BOT_TOKEN in .env or configure issue.token.",
      };
    }

    return checkDiscordForum({
      botToken: token,
      guildId: issue.guild_id,
      forumChannelId: issue.forum_channel_id,
      runTag: issue.run_tag ?? "autohealer",
      fetch,
    });
  },

  collectRunSecrets(issue, defaults) {
    if (issue.provider !== "discord") {
      return [];
    }

    const token = issue.token ?? defaults.discord_bot_token;

    return token ? [token] : [];
  },

  createRunFollowUp(client, issue) {
    if (issue.provider !== "discord" || issue.thread_replies === false) {
      return undefined;
    }

    if (!(client instanceof DiscordForumProvider)) {
      return undefined;
    }

    return new DiscordIssueRunFollowUp(client);
  },
};
