import { resolveWatchOptions as resolveIssueWatchOptions } from "../providers/issue-service.js";
import type { IssueConfig } from "./schema.js";
import type { CliWatchOverrides, ResolvedWatchOptions } from "../providers/types.js";

export type { ResolvedWatchOptions } from "../providers/types.js";

export function resolveWatchOptions(issue: IssueConfig, cli: CliWatchOverrides): ResolvedWatchOptions {
  return resolveIssueWatchOptions(issue, cli);
}
