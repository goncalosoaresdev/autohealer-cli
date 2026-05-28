import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Command } from "commander";
import {
  executeRunsList,
  formatRunsTable,
  parseRunsListLimit,
  registerRunsCommand,
} from "../../src/commands/runs.js";
import { RunStore, resolveStateDatabasePath } from "../../src/state/run-store.js";
import type { RunRecord } from "../../src/state/run-store.js";

describe("parseRunsListLimit", () => {
  it("parses and caps limits", () => {
    expect(parseRunsListLimit("10")).toBe(10);
    expect(parseRunsListLimit("500")).toBe(500);
    expect(parseRunsListLimit("999")).toBe(500);
  });

  it("rejects invalid limits", () => {
    expect(() => parseRunsListLimit("0")).toThrow("--limit must be an integer");
    expect(() => parseRunsListLimit("nope")).toThrow("--limit must be an integer");
  });
});

describe("formatRunsTable", () => {
  it("formats rows with placeholders for missing pull requests", () => {
    const rows: RunRecord[] = [
      {
        id: 12,
        workflowName: "backend",
        issueProvider: "sentry",
        issueId: "121148893",
        repoName: "goncalosoaresdev/sandora",
        status: "succeeded",
        failureReason: null,
        pullRequestUrl: "https://github.com/org/repo/pull/42",
        selectedAgent: "builder-1",
        reviewCyclesUsed: 1,
        startedAt: "2026-05-27 19:02:11",
        completedAt: "2026-05-27 19:05:11",
      },
      {
        id: 10,
        workflowName: "backend",
        issueProvider: "sentry",
        issueId: "121148700",
        repoName: "goncalosoaresdev/sandora",
        status: "started",
        failureReason: null,
        pullRequestUrl: null,
        selectedAgent: null,
        reviewCyclesUsed: null,
        startedAt: "2026-05-27 18:50:00",
        completedAt: null,
      },
    ];

    const lines = formatRunsTable(rows);

    expect(lines[0]).toContain("ID");
    expect(lines[1]).toContain("121148893");
    expect(lines[1]).toContain("pull/42");
    expect(lines[2]).toContain("121148700");
    expect(lines[2]).toContain("—");
  });
});

describe("runs list command", () => {
  const tempDirs: string[] = [];
  let logSpy: ReturnType<typeof vi.spyOn>;

  afterEach(async () => {
    logSpy?.mockRestore();

    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  async function createWorkDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-runs-list-"));
    tempDirs.push(dir);
    return dir;
  }

  it("registers runs list with status choices", () => {
    const program = new Command();
    registerRunsCommand(program);

    const runs = program.commands.find((command) => command.name() === "runs");
    const list = runs?.commands.find((command) => command.name() === "list");

    expect(list?.helpInformation()).toContain("--status");
    expect(list?.helpInformation()).toContain("started");
  });

  it("prints No runs found for an empty database", async () => {
    const workDir = await createWorkDir();
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await executeRunsList({ workDir });

    expect(logSpy).toHaveBeenCalledWith("No runs found.");
  });

  it("lists runs from the configured work directory", async () => {
    const workDir = await createWorkDir();
    const store = RunStore.open(resolveStateDatabasePath(workDir));
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: "42",
      repoName: "org/repo",
    });
    store.completeSuccess(runId, { pullRequestUrl: "https://github.example/pull/7" });
    store.close();

    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await executeRunsList({ workDir, workflow: "backend" });

    const output = logSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");
    expect(output).toContain("backend");
    expect(output).toContain("42");
    expect(output).toContain("pull/7");
  });

  it("rejects invalid limits via executeRunsList", async () => {
    const workDir = await createWorkDir();
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(executeRunsList({ workDir, limit: "0" })).rejects.toThrow("--limit must be an integer");
  });
});
