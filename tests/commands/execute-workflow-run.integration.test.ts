import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PatchCandidate } from "../../src/review/patch-selection.js";

const mocks = vi.hoisted(() => ({
  loadWorkflowIssue: vi.fn(),
  resolveBaseBranch: vi.fn(),
  createPullRequestClient: vi.fn(),
  ensureRepository: vi.fn(),
  executeBuilderPhase: vi.fn(),
  finalizeSuccessfulRun: vi.fn(),
  ensureLocalOrCloudSession: vi.fn(),
  ensureAuthenticated: vi.fn(),
  ensureEntitled: vi.fn(),
  failRun: vi.fn(),
}));

vi.mock("../../src/auth/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/auth/index.js")>();
  return {
    ...actual,
    ensureLocalOrCloudSession: mocks.ensureLocalOrCloudSession,
    ensureAuthenticated: mocks.ensureAuthenticated,
    ensureEntitled: mocks.ensureEntitled,
  };
});

vi.mock("../../src/providers/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/providers/index.js")>();
  return {
    ...actual,
    loadWorkflowIssue: mocks.loadWorkflowIssue,
  };
});

vi.mock("../../src/repositories/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/repositories/index.js")>();
  return {
    ...actual,
    resolveBaseBranch: mocks.resolveBaseBranch,
    createPullRequestClient: mocks.createPullRequestClient,
  };
});

vi.mock("../../src/repositories/worktree-manager.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/repositories/worktree-manager.js")>();

  return {
    ...actual,
    WorktreeManager: class {
      ensureRepository = mocks.ensureRepository;
    },
  };
});

vi.mock("../../src/commands/builder-phase.js", () => ({
  executeBuilderPhase: mocks.executeBuilderPhase,
}));

vi.mock("../../src/commands/finalize-run.js", () => ({
  finalizeSuccessfulRun: mocks.finalizeSuccessfulRun,
}));

vi.mock("../../src/commands/run-notifications.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/commands/run-notifications.js")>();

  return {
    ...actual,
    createRunNotifier: vi.fn((input) => {
      const notifier = actual.createRunNotifier(input);

      return {
        ...notifier,
        failRun: mocks.failRun.mockImplementation((notice) => notifier.failRun(notice)),
      };
    }),
  };
});

import { NotAuthenticatedError } from "../../src/auth/index.js";
import { executeWorkflowRun } from "../../src/commands/execute-workflow-run.js";
import { RunStore, resolveStateDatabasePath } from "../../src/state/run-store.js";

const MINIMAL_CONFIG = `version: 1
defaults:
  github_token: \${GITHUB_TOKEN}
  sentry_token: \${SENTRY_TOKEN}
agents:
  builder:
    type: codex
    goal: fix_issue
    instances: 1
workflows:
  backend:
    issue:
      provider: sentry
      org: my-org
      project: backend-api
    repo:
      provider: github
      name: my-org/backend-api
      branch: main
    agents:
      - builder
    notify:
      discord:
        webhook_url: \${DISCORD_WEBHOOK_URL}
`;

const testIssue = {
  id: "120189445",
  provider: "sentry" as const,
  title: "TypeError in users.show",
  url: "https://sentry.io/issues/120189445/",
  metadata: {},
};

const selectedCandidate: PatchCandidate = {
  agentName: "builder",
  instance: 1,
  workspacePath: "/tmp/autohealer/backend-120189445-builder-1",
  branchName: "autohealer/backend-120189445-builder-1",
  exitCode: 0,
  hasChanges: true,
  diff: "diff --git a/src/users.ts b/src/users.ts",
  completedOrder: 1,
  validationPassed: true,
};

const workDirs: string[] = [];

async function createHarness(): Promise<{ workDir: string; configPath: string }> {
  const workDir = await mkdtemp(join(tmpdir(), "autohealer-orchestrator-"));
  workDirs.push(workDir);
  const configPath = join(workDir, "autohealer.yml");
  await writeFile(configPath, MINIMAL_CONFIG, "utf8");
  return { workDir, configPath };
}

function openRunStore(workDir: string): RunStore {
  return RunStore.open(resolveStateDatabasePath(workDir));
}

beforeEach(() => {
  process.env.AUTOHEALER_SKIP_AUTH = "1";
  process.env.AUTOHEALER_DEV_MODE = "1";
  process.env.GITHUB_TOKEN = "github-token";
  process.env.SENTRY_TOKEN = "sentry-token";
  process.env.DISCORD_WEBHOOK_URL = "https://discord.example/webhook";

  mocks.ensureLocalOrCloudSession.mockResolvedValue(undefined);
  mocks.ensureAuthenticated.mockResolvedValue(undefined);
  mocks.ensureEntitled.mockResolvedValue({ active: true, plan: "free" });
  mocks.loadWorkflowIssue.mockResolvedValue({
    issue: testIssue,
    timerLabel: "sentry_issue",
  });
  mocks.resolveBaseBranch.mockResolvedValue("main");
  mocks.createPullRequestClient.mockReturnValue({
    createDraftPullRequest: vi.fn(),
  });
  mocks.ensureRepository.mockResolvedValue({
    repoCachePath: "/tmp/autohealer/repo-cache",
  });
  mocks.executeBuilderPhase.mockResolvedValue({
    ok: true,
    selection: selectedCandidate,
    reviewDecisions: [],
    reviewCyclesUsed: 0,
  });
  mocks.finalizeSuccessfulRun.mockImplementation(async (input) => {
    input.completeSuccess({
      pullRequestUrl: "https://github.example/org/repo/pull/42",
      selectedAgent: "builder-1",
      reviewCyclesUsed: 0,
    });
  });
  mocks.failRun.mockReset();
});

afterEach(async () => {
  delete process.env.AUTOHEALER_SKIP_AUTH;
  delete process.env.AUTOHEALER_DEV_MODE;
  delete process.env.GITHUB_TOKEN;
  delete process.env.SENTRY_TOKEN;
  delete process.env.DISCORD_WEBHOOK_URL;

  vi.clearAllMocks();

  await Promise.all(workDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("executeWorkflowRun integration", () => {
  it("completes a successful run end-to-end", async () => {
    const { workDir, configPath } = await createHarness();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      skipReview: true,
    });

    expect(exitCode).toBe(0);
    expect(mocks.loadWorkflowIssue).toHaveBeenCalledOnce();
    expect(mocks.ensureRepository).toHaveBeenCalledOnce();
    expect(mocks.executeBuilderPhase).toHaveBeenCalledOnce();
    expect(mocks.finalizeSuccessfulRun).toHaveBeenCalledOnce();

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toMatchObject({
      status: "succeeded",
      issueId: testIssue.id,
      pullRequestUrl: "https://github.example/org/repo/pull/42",
      selectedAgent: "builder-1",
    });
    store.close();
  });

  it("returns 1 when auth fails before starting a run", async () => {
    delete process.env.AUTOHEALER_SKIP_AUTH;
    delete process.env.AUTOHEALER_DEV_MODE;
    mocks.ensureLocalOrCloudSession.mockRejectedValue(new NotAuthenticatedError());

    const { workDir, configPath } = await createHarness();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toBeNull();
    store.close();
  });

  it("marks the run failed when the builder phase fails", async () => {
    const { workDir, configPath } = await createHarness();

    mocks.executeBuilderPhase.mockImplementation(async (input) => {
      await input.runNotifier.failRun({ reason: "No builder candidate exited successfully with changes." });
      return { ok: false };
    });

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      skipReview: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.finalizeSuccessfulRun).not.toHaveBeenCalled();

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toMatchObject({
      status: "failed",
      failureReason: "No builder candidate exited successfully with changes.",
    });
    store.close();
  });

  it("blocks manual runs when another run is already in progress", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const existingRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.updateRunStartedAt(existingRunId, "2099-01-01 00:00:00");
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();

    const verifyStore = openRunStore(workDir);
    expect(verifyStore.getRun(existingRunId)?.status).toBe("started");
    verifyStore.close();
  });

  it("blocks manual runs when a pull request already exists", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const previousRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.completeSuccess(previousRunId, {
      pullRequestUrl: "https://github.example/org/repo/pull/7",
    });
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      skipReview: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();
    expect(mocks.finalizeSuccessfulRun).not.toHaveBeenCalled();

    const verifyStore = openRunStore(workDir);
    expect(verifyStore.getRun(previousRunId)).toMatchObject({
      status: "succeeded",
      pullRequestUrl: "https://github.example/org/repo/pull/7",
    });
    expect(verifyStore.getRun(2)).toBeNull();
    verifyStore.close();
  });

  it("fails after builder success when a duplicate pull request appears during the run", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const previousRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.completeSuccess(previousRunId, {
      pullRequestUrl: "https://github.example/org/repo/pull/7",
    });
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      skipReview: true,
      force: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).toHaveBeenCalledOnce();
    expect(mocks.finalizeSuccessfulRun).not.toHaveBeenCalled();

    const verifyStore = openRunStore(workDir);
    expect(verifyStore.getRun(2)).toMatchObject({
      status: "failed",
      failureReason: expect.stringContaining("pull request already exists"),
    });
    verifyStore.close();
  });

  it("marks the run failed when git setup throws after the run starts", async () => {
    const { workDir, configPath } = await createHarness();
    mocks.ensureRepository.mockRejectedValue(new Error("git fetch failed"));

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      skipReview: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();
    expect(mocks.failRun).toHaveBeenCalledWith({ reason: "git fetch failed" });

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toMatchObject({
      status: "failed",
      failureReason: "git fetch failed",
    });
    store.close();
  });

  it("marks a watch-claimed run failed when repo credentials are missing", async () => {
    delete process.env.GITHUB_TOKEN;

    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const claimedRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      runId: claimedRunId,
    });

    expect(exitCode).toBe(1);
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();

    const verifyStore = openRunStore(workDir);
    expect(verifyStore.getRun(claimedRunId)).toMatchObject({
      status: "failed",
      failureReason: expect.stringContaining("GitHub token missing"),
    });
    verifyStore.close();
  });

  it("returns 1 for unknown workflows without touching run state", async () => {
    const { workDir, configPath } = await createHarness();

    const exitCode = await executeWorkflowRun({
      workflowName: "missing",
      issueReference: testIssue.id,
      configPath,
      workDir,
    });

    expect(exitCode).toBe(1);
    expect(mocks.loadWorkflowIssue).not.toHaveBeenCalled();

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toBeNull();
    store.close();
  });

  it("completes dry run without side effects", async () => {
    const { workDir, configPath } = await createHarness();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      dryRun: true,
      skipReview: true,
    });

    expect(exitCode).toBe(0);
    expect(mocks.ensureRepository).not.toHaveBeenCalled();
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();
    expect(mocks.finalizeSuccessfulRun).not.toHaveBeenCalled();

    const store = openRunStore(workDir);
    expect(store.getRun(1)).toBeNull();
    store.close();
  });

  it("blocks dry run when another run is in progress", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const existingRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.updateRunStartedAt(existingRunId, "2099-01-01 00:00:00");
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      dryRun: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.ensureRepository).not.toHaveBeenCalled();
  });

  it("blocks dry run when a pull request already exists", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const previousRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.completeSuccess(previousRunId, {
      pullRequestUrl: "https://github.example/org/repo/pull/7",
    });
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      dryRun: true,
      force: true,
    });

    expect(exitCode).toBe(1);
    expect(mocks.ensureRepository).not.toHaveBeenCalled();
  });

  it("allows dry run with force when another run is in progress", async () => {
    const { workDir, configPath } = await createHarness();
    const store = openRunStore(workDir);
    const existingRunId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: testIssue.id,
      repoName: "my-org/backend-api",
    });
    store.updateRunStartedAt(existingRunId, "2099-01-01 00:00:00");
    store.close();

    const exitCode = await executeWorkflowRun({
      workflowName: "backend",
      issueReference: testIssue.id,
      configPath,
      workDir,
      dryRun: true,
      force: true,
    });

    expect(exitCode).toBe(0);
    expect(mocks.ensureRepository).not.toHaveBeenCalled();
    expect(mocks.executeBuilderPhase).not.toHaveBeenCalled();
  });
});
