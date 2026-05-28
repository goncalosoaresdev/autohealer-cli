import { resolveBaseWatchOptions } from "../../config/watch-options.js";
import type { IssueConfig } from "../../config/schema.js";
import { checkSentryProject } from "../../doctor/api-checks.js";
import type { IssueProviderDefinition } from "../types.js";
import { parseSentryIssueReference } from "./reference.js";
import { SentryProvider } from "./sentry-provider.js";

export const sentryIssueProviderDefinition: IssueProviderDefinition = {
  id: "sentry",
  timerLabel: "sentry",
  supportsWatchQuery: true,
  missingCredentialMessage:
    "Sentry token missing. Set SENTRY_TOKEN in .env or configure issue.token for this workflow.",

  parseReference(_issue, reference) {
    return parseSentryIssueReference(reference);
  },

  resolveCredential(issue, defaults) {
    if (issue.provider !== "sentry") {
      return undefined;
    }

    return issue.token ?? defaults.sentry_token;
  },

  createClient(issue, credential, _context) {
    if (issue.provider !== "sentry") {
      throw new Error("Sentry provider definition received a non-Sentry issue config.");
    }

    return new SentryProvider({
      token: credential,
      org: issue.org,
      project: issue.project,
    });
  },

  resolveWatchOptions(issue, cli) {
    if (issue.provider !== "sentry") {
      throw new Error("Sentry provider definition received a non-Sentry issue config.");
    }

    const base = resolveBaseWatchOptions({
      cli,
      watch: issue.watch,
    });

    return {
      ...base,
      query: cli.query ?? (issue.watch?.query ?? "is:unresolved"),
    };
  },

  watchStatusMessage(issue, watchOptions) {
    if (issue.provider !== "sentry") {
      return "Polling Sentry...";
    }

    const query = watchOptions.query ?? "is:unresolved";
    return `Polling Sentry (${issue.org}/${issue.project}) with query "${query}"...`;
  },

  async doctorCheck({ issue, defaults, fetch }) {
    if (issue.provider !== "sentry") {
      throw new Error("Sentry provider definition received a non-Sentry issue config.");
    }

    const token = issue.token ?? defaults.sentry_token;

    if (!token) {
      return {
        ok: false,
        message: "Sentry token missing",
        detail: "Set SENTRY_TOKEN in .env or configure issue.token.",
      };
    }

    return checkSentryProject({
      token,
      org: issue.org,
      project: issue.project,
      fetch,
    });
  },

  collectRunSecrets(issue, defaults) {
    if (issue.provider !== "sentry") {
      return [];
    }

    const token = issue.token ?? defaults.sentry_token;

    return token ? [token] : [];
  },
};
