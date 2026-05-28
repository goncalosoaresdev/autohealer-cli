import type { Command } from "commander";
import { Option } from "commander";
import { RunStore, resolveStateDatabasePath, type RunRecord, type RunStatus } from "../state/run-store.js";
import { defaultWorkDir } from "../paths.js";
import { failure, info } from "../utils/logger.js";

export const RUN_STATUS_VALUES = ["started", "succeeded", "failed"] as const;

const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 500;

type RunsListOptions = {
  workflow?: string;
  status?: RunStatus;
  limit?: string;
  workDir?: string;
};

export function parseRunsListLimit(value: string): number {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed < MIN_LIMIT) {
    throw new Error(`--limit must be an integer between ${MIN_LIMIT} and ${MAX_LIMIT}.`);
  }

  return Math.min(parsed, MAX_LIMIT);
}

export function formatRunsTable(rows: RunRecord[]): string[] {
  if (rows.length === 0) {
    return [];
  }

  const header =
    `${padColumn("ID", 4)}  ` +
    `${padColumn("WORKFLOW", 10)}  ` +
    `${padColumn("STATUS", 10)}  ` +
    `${padColumn("ISSUE", 12)}  ` +
    `${padColumn("REPO", 24)}  ` +
    `${padColumn("STARTED (UTC)", 19)}  ` +
    "PR";

  const lines = rows.map((row) => {
    const pullRequest = row.pullRequestUrl ? truncateEnd(row.pullRequestUrl, 48) : "—";

    return (
      `${padColumn(String(row.id), 4)}  ` +
      `${padColumn(row.workflowName, 10)}  ` +
      `${padColumn(row.status, 10)}  ` +
      `${padColumn(row.issueId, 12)}  ` +
      `${padColumn(row.repoName, 24)}  ` +
      `${padColumn(row.startedAt, 19)}  ` +
      pullRequest
    );
  });

  return [header, ...lines];
}

export async function executeRunsList(options: RunsListOptions): Promise<void> {
  const workDir = options.workDir ?? defaultWorkDir();
  const limit = options.limit === undefined ? DEFAULT_LIMIT : parseRunsListLimit(options.limit);
  const databasePath = resolveStateDatabasePath(workDir);
  const store = RunStore.open(databasePath);

  try {
    const rows = store.listRuns({
      workflowName: options.workflow,
      status: options.status,
      limit,
    });

    if (rows.length === 0) {
      info("No runs found.");
      return;
    }

    for (const line of formatRunsTable(rows)) {
      info(line);
    }
  } finally {
    store.close();
  }
}

export function registerRunsCommand(program: Command): void {
  const runs = program.command("runs").description("Inspect local run history (SQLite).");

  runs
    .command("list")
    .description("List recent workflow runs from state.db.")
    .option("--workflow <name>", "Filter by workflow name.")
    .addOption(
      new Option("--status <status>", "Filter by run status.").choices([...RUN_STATUS_VALUES]),
    )
    .option("--limit <count>", "Maximum rows to show.", String(DEFAULT_LIMIT))
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .action(async (options: RunsListOptions) => {
      try {
        await executeRunsList(options);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failure(message);
        process.exitCode = 1;
      }
    });
}

function padColumn(value: string, width: number): string {
  if (value.length > width) {
    return truncateEnd(value, width);
  }

  return value.padEnd(width, " ");
}

function truncateEnd(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  if (maxLength <= 1) {
    return value.slice(0, maxLength);
  }

  return `${value.slice(0, maxLength - 1)}…`;
}
