import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentConfig } from "../config/schema.js";
import type { Issue } from "../core/issue.js";
import { runCommand, type CommandRunner } from "../utils/command.js";
import { abortSignalAfterSeconds, combineAbortSignals } from "../utils/timeout-signal.js";
import { redactSecrets } from "../utils/redact.js";
import {
  buildIssueContext,
  writeAgentContract,
  type BuilderReviewFeedback,
  type IssueContext,
} from "./agent-contract.js";
import {
  buildClaudeAgentArgs,
  extractClaudeStructuredOutput,
  readReviewJsonSchema,
} from "./claude-agent.js";
import { buildCopilotAgentArgs } from "./copilot-agent.js";
import { buildCursorAgentArgs } from "./cursor-agent.js";
import { buildGeminiAgentArgs } from "./gemini-agent.js";
import { extractHeadlessAgentOutput, isHeadlessAgentType } from "./headless-output.js";
import { buildOpencodeAgentArgs } from "./opencode-agent.js";
import {
  unlimitedAgentConcurrency,
  type AgentConcurrencyLimiter,
} from "../utils/agent-concurrency.js";
import { resolveAgentExecutable } from "./agent-commands.js";

export type RunAgentInput = {
  workspacePath: string;
  workflowName: string;
  agentName: string;
  agent: AgentConfig;
  issue: Issue;
  issueContext?: IssueContext;
  patchDiff?: string;
  builderCycle?: number;
  reviewFeedback?: BuilderReviewFeedback;
  secrets?: Array<string | undefined>;
  signal?: AbortSignal;
  timeoutSeconds?: number;
};

export type AgentRunResult = {
  agentName: string;
  workspacePath: string;
  exitCode: number | null;
  hasChanges: boolean;
  cancelled?: boolean;
  diff: string;
  status: string;
  stdout: string;
  stderr: string;
  lastMessage?: string;
  lastMessagePath: string;
  stdoutLogPath: string;
  stderrLogPath: string;
  resultJson?: unknown;
};

async function buildAgentCommand(
  agent: AgentConfig,
  contract: {
    lastMessagePath: string;
    outputSchemaPath?: string;
    instructions: string;
  },
): Promise<{ command: string; args: string[] }> {
  const command = resolveAgentExecutable(agent.type);
  const isReviewer = agent.goal === "review_patch";

  if (agent.type === "claude") {
    const reviewJsonSchema = isReviewer ? await readReviewJsonSchema(contract.outputSchemaPath) : undefined;

    return {
      command,
      args: await buildClaudeAgentArgs({
        isReviewer,
        reviewJsonSchema,
      }),
    };
  }

  if (agent.type === "codex") {
    const args = [
      "exec",
      "--sandbox",
      isReviewer ? "read-only" : "workspace-write",
    ];

    if (isReviewer && contract.outputSchemaPath) {
      args.push("--output-schema", contract.outputSchemaPath);
    }

    args.push("--output-last-message", contract.lastMessagePath);

    return {
      command,
      args,
    };
  }

  if (agent.type === "cursor") {
    return {
      command,
      args: buildCursorAgentArgs(isReviewer),
    };
  }

  if (agent.type === "opencode") {
    return {
      command,
      args: buildOpencodeAgentArgs(isReviewer),
    };
  }

  if (agent.type === "gemini") {
    return {
      command,
      args: buildGeminiAgentArgs(isReviewer),
    };
  }

  if (agent.type === "copilot") {
    return {
      command,
      args: buildCopilotAgentArgs(isReviewer, contract.instructions),
    };
  }

  throw new Error(`Unsupported agent type "${agent.type}".`);
}

export type AgentRunnerOptions = {
  commandRunner?: CommandRunner;
  concurrencyLimiter?: AgentConcurrencyLimiter;
};

export class AgentRunner {
  private readonly commandRunner: CommandRunner;
  private readonly concurrencyLimiter: AgentConcurrencyLimiter;

  constructor(options: AgentRunnerOptions | CommandRunner = {}) {
    if (typeof options === "function") {
      this.commandRunner = options;
      this.concurrencyLimiter = unlimitedAgentConcurrency();
      return;
    }

    this.commandRunner = options.commandRunner ?? runCommand;
    this.concurrencyLimiter = options.concurrencyLimiter ?? unlimitedAgentConcurrency();
  }

  async run(input: RunAgentInput): Promise<AgentRunResult> {
    return this.concurrencyLimiter.run(() => this.runAgent(input));
  }

  private async runAgent(input: RunAgentInput): Promise<AgentRunResult> {
    const issueContext = input.issueContext ?? buildIssueContext(input.issue);
    const contract = await writeAgentContract({
      ...input,
      issueContext,
    });
    const command = await buildAgentCommand(input.agent, contract);
    const secrets = input.secrets ?? [];
    const signals = [input.signal, input.timeoutSeconds ? abortSignalAfterSeconds(input.timeoutSeconds) : undefined].filter(
      (value): value is AbortSignal => value !== undefined,
    );
    const signal = signals.length > 0 ? combineAbortSignals(...signals) : undefined;

    let agentResult = await this.commandRunner(command.command, command.args, {
      cwd: input.workspacePath,
      input: contract.instructions,
      signal,
    });

    if (
      shouldRetryCodexReviewWithoutSchema(input.agent, command.args, agentResult.stderr) &&
      contract.outputSchemaPath
    ) {
      const fallbackArgs = command.args.filter((arg, index, args) => {
        return !(arg === "--output-schema" || (index > 0 && args[index - 1] === "--output-schema"));
      });
      agentResult = await this.commandRunner(command.command, fallbackArgs, {
        cwd: input.workspacePath,
        input: contract.instructions,
        signal,
      });
    }
    const cancelled = Boolean(signal?.aborted || agentResult.killed);
    const stdout = redactSecrets(agentResult.stdout, secrets);
    const stderr = redactSecrets(agentResult.stderr, secrets);
    await writeFile(contract.stdoutLogPath, stdout, "utf8");
    await writeFile(contract.stderrLogPath, stderr, "utf8");

    let diff = "";
    let status = "";
    let hasChanges = false;

    if (!cancelled) {
      const [diffResult, statusResult] = await Promise.all([
        this.commandRunner("git", ["diff", "--no-ext-diff"], {
          cwd: input.workspacePath,
        }),
        this.commandRunner("git", ["status", "--porcelain", "--", ".", ":(exclude).autohealer"], {
          cwd: input.workspacePath,
        }),
      ]);
      diff = diffResult.stdout;
      status = statusResult.stdout;
      hasChanges = status.trim().length > 0;
    }

    if (!cancelled && isHeadlessAgentType(input.agent.type)) {
      await ensureHeadlessLastMessage(contract.lastMessagePath, stdout, input.agent.type);
    }

    if (!cancelled && input.agent.type === "claude") {
      await ensureClaudeResultJson(contract.resultPath, stdout);
    }

    const lastMessage = cancelled ? undefined : await readOptionalFile(contract.lastMessagePath);
    const resultJson = cancelled ? undefined : await readAgentResultJson(contract.resultPath);

    return {
      agentName: input.agentName,
      workspacePath: input.workspacePath,
      exitCode: agentResult.exitCode,
      hasChanges,
      cancelled,
      diff,
      status,
      stdout,
      stderr,
      lastMessage,
      lastMessagePath: contract.lastMessagePath,
      stdoutLogPath: contract.stdoutLogPath,
      stderrLogPath: contract.stderrLogPath,
      resultJson,
    };
  }
}

async function ensureClaudeResultJson(resultPath: string, stdout: string): Promise<void> {
  const existing = await readResultJson(resultPath);

  if (existing !== undefined) {
    return;
  }

  const structuredOutput = extractClaudeStructuredOutput(stdout);

  if (structuredOutput === undefined) {
    return;
  }

  await writeFile(resultPath, `${JSON.stringify(structuredOutput, null, 2)}\n`, "utf8");
}

async function ensureHeadlessLastMessage(
  lastMessagePath: string,
  stdout: string,
  agentType: AgentConfig["type"],
): Promise<void> {
  const existing = await readOptionalFile(lastMessagePath);

  if (existing?.trim()) {
    return;
  }

  const extracted = extractHeadlessAgentOutput(agentType, stdout);

  if (!extracted) {
    return;
  }

  await writeFile(lastMessagePath, extracted, "utf8");
}

function shouldRetryCodexReviewWithoutSchema(
  agent: AgentConfig,
  args: string[],
  stderr: string,
): boolean {
  if (agent.goal !== "review_patch" || agent.type !== "codex") {
    return false;
  }

  if (!args.includes("--output-schema")) {
    return false;
  }

  return stderr.includes("invalid_json_schema") || stderr.includes("Invalid schema for response_format");
}

async function readAgentResultJson(resultPath: string): Promise<unknown> {
  const resultJson = await readResultJson(resultPath);

  if (resultJson !== undefined) {
    return resultJson;
  }

  if (resultPath.endsWith("builder.result.json")) {
    return readResultJson(join(join(resultPath, ".."), "result.json"));
  }

  return undefined;
}

async function readResultJson(path: string): Promise<unknown> {
  try {
    const content = await readFile(path, "utf8");
    return JSON.parse(content) as unknown;
  } catch {
    return undefined;
  }
}

async function readOptionalFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}
