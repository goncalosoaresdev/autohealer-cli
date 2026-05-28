import { resolveBaseWatchOptions } from "../../config/watch-options.js";
import type { IssueConfig } from "../../config/schema.js";
import { checkJiraProject } from "../../doctor/api-checks.js";
import { MissingRunLabelError } from "../errors.js";
import type { IssueProviderDefinition } from "../types.js";
import { JiraIssueRunFollowUp } from "./issue-follow-up.js";
import { JiraProvider } from "./jira-provider.js";
import { buildJiraWatchQuery, defaultJiraWatchQuery, parseJiraIssueReference } from "./reference.js";

export const jiraIssueProviderDefinition: IssueProviderDefinition = {
  id: "jira",
  timerLabel: "jira",
  supportsWatchQuery: true,
  missingCredentialMessage:
    "Jira credentials missing. Set JIRA_EMAIL and JIRA_TOKEN in .env or configure issue.token and issue.email for this workflow.",

  parseReference(_issue, reference) {
    return parseJiraIssueReference(reference);
  },

  resolveCredential(issue, defaults) {
    if (issue.provider !== "jira") {
      return undefined;
    }

    const token = issue.token ?? defaults.jira_token;
    const email = issue.email ?? defaults.jira_email;

    if (!token || !email) {
      return undefined;
    }

    return token;
  },

  createClient(issue, credential, context) {
    if (issue.provider !== "jira") {
      throw new Error("Jira provider definition received a non-Jira issue config.");
    }

    const email = issue.email ?? context.defaults.jira_email;

    if (!email) {
      throw new Error("Jira email missing. Set JIRA_EMAIL in .env or configure issue.email for this workflow.");
    }

    return new JiraProvider({
      site: issue.site,
      project: issue.project,
      email,
      token: credential,
      runLabel: issue.run_label ?? "autohealer",
      stacktraceField: issue.stacktrace_field,
    });
  },

  resolveWatchOptions(issue, cli) {
    if (issue.provider !== "jira") {
      throw new Error("Jira provider definition received a non-Jira issue config.");
    }

    const base = resolveBaseWatchOptions({
      cli,
      watch: issue.watch,
    });
    const extraJql = cli.query ?? issue.watch?.query;

    return {
      ...base,
      query: buildJiraWatchQuery(issue.project, issue.run_label ?? "autohealer", extraJql),
    };
  },

  validateFetchedIssue({ issue, issueConfig, force }) {
    if (issueConfig.provider !== "jira" || force) {
      return;
    }

    if (issue.metadata.runLabelApplied !== true) {
      throw new MissingRunLabelError(
        [
          `Jira issue is missing the "${issueConfig.run_label ?? "autohealer"}" label.`,
          "Add the label in Jira or pass --force to run anyway.",
        ].join(" "),
      );
    }
  },

  watchStatusMessage(issue, watchOptions) {
    if (issue.provider !== "jira") {
      return "Polling Jira...";
    }

    const query = watchOptions.query ?? defaultJiraWatchQuery(issue.project, issue.run_label ?? "autohealer");
    return `Polling Jira (${issue.site}/${issue.project}) with JQL "${query}"...`;
  },

  async doctorCheck({ issue, defaults, fetch }) {
    if (issue.provider !== "jira") {
      throw new Error("Jira provider definition received a non-Jira issue config.");
    }

    const token = issue.token ?? defaults.jira_token;
    const email = issue.email ?? defaults.jira_email;

    if (!token || !email) {
      return {
        ok: false,
        message: "Jira credentials missing",
        detail: "Set JIRA_EMAIL and JIRA_TOKEN in .env or configure issue.email and issue.token.",
      };
    }

    return checkJiraProject({
      site: issue.site,
      project: issue.project,
      email,
      token,
      fetch,
    });
  },

  collectRunSecrets(issue, defaults) {
    if (issue.provider !== "jira") {
      return [];
    }

    const token = issue.token ?? defaults.jira_token;
    const email = issue.email ?? defaults.jira_email;
    const secrets: string[] = [];

    if (token) {
      secrets.push(token);
    }

    if (email) {
      secrets.push(email);
    }

    return secrets;
  },

  createRunFollowUp(client, issue) {
    if (issue.provider !== "jira" || issue.issue_comments === false) {
      return undefined;
    }

    if (!(client instanceof JiraProvider)) {
      return undefined;
    }

    return new JiraIssueRunFollowUp(client);
  },
};
