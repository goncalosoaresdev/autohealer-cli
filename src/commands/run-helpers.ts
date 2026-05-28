import type { AgentConfig } from "../config/schema.js";
import type { PreparedWorktree } from "../repositories/worktree-manager.js";
import { ValidationRunner } from "../validation/validation-runner.js";
import { redactSecrets } from "../utils/redact.js";
import { failure, info, success } from "../utils/logger.js";

export type ExecuteWorkflowRunInput = {
  workflowName: string;
  issueReference: string;
  configPath: string;
  skipReview?: boolean;
  workDir?: string;
  /** Set when watch mode has already claimed this issue in SQLite. */
  runId?: number;
  /** Allow a manual run even when another run is in progress for this issue. */
  force?: boolean;
  /** Validate preflight and print the planned run without side effects. */
  dryRun?: boolean;
};

export type BuilderTask = {
  key: string;
  agentName: string;
  agent: AgentConfig;
  instance: number;
  worktree: PreparedWorktree;
};

export function outputTail(stdout: string, stderr: string): string {
  const combined = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
  const lines = combined.split("\n").filter(Boolean);

  return lines.slice(-12).join("\n");
}

export function logAgentResult(
  label: string,
  agentResult: {
    exitCode: number | null;
    hasChanges: boolean;
    cancelled?: boolean;
    stdout: string;
    stderr: string;
    stdoutLogPath: string;
    stderrLogPath: string;
  },
  secrets: string[],
): void {
  if (agentResult.cancelled) {
    info(`${label} cancelled or timed out`);
    return;
  }

  if (agentResult.exitCode === 0) {
    success(`Finished ${label}`);
  } else {
    failure(`${label} exited with code ${agentResult.exitCode ?? "unknown"}`);
    const tail = outputTail(agentResult.stdout, agentResult.stderr);

    if (tail) {
      info("Last agent output:");
      for (const line of redactSecrets(tail, secrets).split("\n")) {
        info(`  ${line}`);
      }
    }
  }

  if (agentResult.hasChanges) {
    success(`${label} produced workspace changes`);
  } else {
    info(`${label} did not produce workspace changes`);
  }

  info("Logs:");
  info(`  stdout: ${agentResult.stdoutLogPath}`);
  info(`  stderr: ${agentResult.stderrLogPath}`);
}

export function logValidationResults(
  candidate: { agentName: string; instance: number },
  validation: Awaited<ReturnType<ValidationRunner["run"]>>,
  secrets: string[],
): boolean {
  for (const result of validation.results) {
    if (result.exitCode === 0) {
      success(`Validation passed: ${result.command}`);
    } else {
      failure(`Validation failed: ${result.command}`);
      const tail = outputTail(result.stdout, result.stderr);

      if (tail) {
        info("Last validation output:");
        for (const line of redactSecrets(tail, secrets).split("\n")) {
          info(`  ${line}`);
        }
      }
    }

    info("Validation logs:");
    info(`  stdout: ${result.stdoutLogPath}`);
    info(`  stderr: ${result.stderrLogPath}`);
  }

  return validation.ok;
}
