import { resolveBaseWatchOptions } from "../../config/watch-options.js";
import type { IssueConfig } from "../../config/schema.js";
import { checkGithubIssues } from "../../doctor/api-checks.js";
import { MissingRunLabelError } from "../errors.js";
import type { IssueProviderDefinition } from "../types.js";
import { GithubIssuesProvider } from "./github-issues-provider.js";
import { GithubIssueRunFollowUp } from "./issue-follow-up.js";
import { parseGithubIssueReference, resolveGithubIssuesRepoName } from "./reference.js";
import { buildGithubWatchSearchQuery, defaultGithubWatchSearchQuery } from "./search-query.js";

export const githubIssuesProviderDefinition: IssueProviderDefinition = {
  id: "github",
  timerLabel: "github_issues",
  supportsWatchQuery: true,
  missingCredentialMessage:
    "GitHub token missing. Set GITHUB_TOKEN in .env or configure issue.token for this workflow.",

  parseReference(issue, reference) {
    if (issue.provider !== "github") {
      throw new Error("GitHub issue provider definition received a non-GitHub issue config.");
    }

    return parseGithubIssueReference(reference, resolveGithubIssuesRepoName(issue));
  },

  resolveCredential(issue, defaults) {
    if (issue.provider !== "github") {
      return undefined;
    }

    return issue.token ?? defaults.github_token;
  },

  createClient(issue, credential, _context) {
    if (issue.provider !== "github") {
      throw new Error("GitHub issue provider definition received a non-GitHub issue config.");
    }

    return new GithubIssuesProvider({
      repoName: resolveGithubIssuesRepoName(issue),
      token: credential,
      runLabel: issue.run_label ?? "autohealer",
    });
  },

  resolveWatchOptions(issue, cli) {
    if (issue.provider !== "github") {
      throw new Error("GitHub issue provider definition received a non-GitHub issue config.");
    }

    const base = resolveBaseWatchOptions({
      cli,
      watch: issue.watch,
    });
    const extraQuery = cli.query ?? issue.watch?.query;
    const repoName = resolveGithubIssuesRepoName(issue);

    return {
      ...base,
      query: buildGithubWatchSearchQuery(repoName, issue.run_label ?? "autohealer", extraQuery),
    };
  },

  validateFetchedIssue({ issue, issueConfig, force }) {
    if (issueConfig.provider !== "github" || force) {
      return;
    }

    if (issue.metadata.runLabelApplied !== true) {
      throw new MissingRunLabelError(
        [
          `GitHub issue is missing the "${issueConfig.run_label ?? "autohealer"}" label.`,
          "Add the label on GitHub or pass --force to run anyway.",
        ].join(" "),
      );
    }
  },

  watchStatusMessage(issue, watchOptions) {
    if (issue.provider !== "github") {
      return "Polling GitHub issues...";
    }

    const repoName = resolveGithubIssuesRepoName(issue);
    const query = watchOptions.query ?? defaultGithubWatchSearchQuery(repoName, issue.run_label ?? "autohealer");

    return `Polling GitHub issues (${repoName}) with search "${query}"...`;
  },

  async doctorCheck({ issue, defaults, fetch }) {
    if (issue.provider !== "github") {
      throw new Error("GitHub issue provider definition received a non-GitHub issue config.");
    }

    const token = issue.token ?? defaults.github_token;

    if (!token) {
      return {
        ok: false,
        message: "GitHub token missing",
        detail: "Set GITHUB_TOKEN in .env or configure issue.token.",
      };
    }

    return checkGithubIssues({
      repoName: resolveGithubIssuesRepoName(issue),
      runLabel: issue.run_label ?? "autohealer",
      token,
      fetch,
    });
  },

  collectRunSecrets(issue, defaults) {
    if (issue.provider !== "github") {
      return [];
    }

    const token = issue.token ?? defaults.github_token;

    return token ? [token] : [];
  },

  createRunFollowUp(client, issue) {
    if (issue.provider !== "github" || issue.issue_comments === false) {
      return undefined;
    }

    if (!(client instanceof GithubIssuesProvider)) {
      return undefined;
    }

    return new GithubIssueRunFollowUp(client);
  },
};
