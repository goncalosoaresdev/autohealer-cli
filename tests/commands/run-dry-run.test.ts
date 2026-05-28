import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDryRunPlan,
  checkDryRunBlocker,
} from "../../src/commands/run-dry-run-plan.js";
import { planWorktreeLayout } from "../../src/repositories/worktree-manager.js";
import { RunStore } from "../../src/state/run-store.js";
import type { AutohealerConfig, WorkflowConfig } from "../../src/config/schema.js";

const workflow: WorkflowConfig = {
  issue: {
    provider: "sentry",
    org: "my-org",
    project: "backend-api",
    token: "sentry-token",
  },
  repo: {
    provider: "github",
    name: "my-org/backend-api",
    branch: "main",
  },
  agents: ["builder", "reviewer"],
  notify: {
    discord: {
      webhook_url: "https://discord.example/webhook",
    },
  },
  validation: {
    commands: ["npm test"],
  },
  cleanup_after_success: true,
};

const config = {
  version: 1,
  defaults: {
    max_review_cycles: 3,
    agent_timeout_seconds: 1800,
    validation_timeout_seconds: 600,
  },
  agents: {
    builder: {
      type: "codex",
      goal: "fix_issue",
      instances: 2,
    },
    reviewer: {
      type: "codex",
      goal: "review_patch",
      instances: 1,
    },
  },
  workflows: {
    backend: workflow,
  },
} as AutohealerConfig;

const issue = {
  id: "120189445",
  provider: "sentry" as const,
  title: "TypeError in users.show",
  metadata: {},
};

describe("checkDryRunBlocker", () => {
  it("allows when no blocker exists", () => {
    const store = RunStore.inMemory();

    expect(
      checkDryRunBlocker({
        runStore: store,
        workflowName: "backend",
        issue,
        repoName: "my-org/backend-api",
        inProgressStaleMinutes: 720,
      }),
    ).toEqual({ blocked: false });

    store.close();
  });

  it("blocks when a pull request already exists", () => {
    const store = RunStore.inMemory();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: issue.id,
      repoName: "my-org/backend-api",
    });
    store.completeSuccess(runId, {
      pullRequestUrl: "https://github.example/org/repo/pull/7",
    });

    expect(
      checkDryRunBlocker({
        runStore: store,
        workflowName: "backend",
        issue,
        repoName: "my-org/backend-api",
        inProgressStaleMinutes: 720,
        force: true,
      }),
    ).toEqual({
      blocked: true,
      reason: "existing_pull_request",
      detail: "https://github.example/org/repo/pull/7",
    });

    store.close();
  });

  it("blocks in-progress runs unless force is set", () => {
    const store = RunStore.inMemory();
    const runId = store.startRun({
      workflowName: "backend",
      issueProvider: "sentry",
      issueId: issue.id,
      repoName: "my-org/backend-api",
    });
    store.updateRunStartedAt(runId, "2099-01-01 00:00:00");

    expect(
      checkDryRunBlocker({
        runStore: store,
        workflowName: "backend",
        issue,
        repoName: "my-org/backend-api",
        inProgressStaleMinutes: 720,
      }),
    ).toMatchObject({
      blocked: true,
      reason: "run_in_progress",
    });

    expect(
      checkDryRunBlocker({
        runStore: store,
        workflowName: "backend",
        issue,
        repoName: "my-org/backend-api",
        inProgressStaleMinutes: 720,
        force: true,
      }),
    ).toEqual({ blocked: false });

    store.close();
  });
});

describe("buildDryRunPlan", () => {
  const workDir = join("/tmp", "autohealer");

  it("lists builders, reviewers, and validation from config", () => {
    const plan = buildDryRunPlan({
      workflowName: "backend",
      workflow,
      config,
      issue,
      workDir,
      baseBranch: "main",
      skipReview: false,
      forceBypassInProgress: false,
    });

    expect(plan.builders).toHaveLength(2);
    expect(plan.reviewers).toHaveLength(1);
    expect(plan.validationCommands).toEqual(["npm test"]);
    expect(plan.notificationChannels).toEqual(["discord"]);
    expect(plan.cleanupAfterSuccess).toBe(true);
    expect(plan.repoCachePath).toBe(join(workDir, "repos", "my-org__backend-api.git"));
  });

  it("uses planWorktreeLayout for builder paths", () => {
    const plan = buildDryRunPlan({
      workflowName: "backend",
      workflow,
      config,
      issue,
      workDir,
      baseBranch: "main",
      skipReview: true,
      forceBypassInProgress: false,
    });

    const expected = planWorktreeLayout({
      rootDir: workDir,
      workflowName: "backend",
      issueId: issue.id,
      agentName: "builder",
      instance: 1,
    });

    expect(plan.builders[0]).toMatchObject(expected);
  });
});
