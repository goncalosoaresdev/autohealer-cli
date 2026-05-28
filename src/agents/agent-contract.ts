import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentConfig } from "../config/schema.js";
import type { Issue } from "../core/issue.js";
import type { ReviewDecision } from "../review/review-decision.js";
import reviewOutputSchema from "./review-output-schema.json" with { type: "json" };
import { collectSnippetRequests, loadSourceSnippets } from "./source-snippets.js";
import { extractTargetHints } from "./target-hints.js";

const STACKTRACE_MAX_LINES = 20;
const REVIEW_DIFF_MAX_BYTES = 32 * 1024;
const COMPACT_TARGET_HINTS = 3;

export type IssueContext = {
  issueMarkdown: string;
  targetHints: string[];
  compactSummary: string;
};

export type BuilderReviewFeedback = {
  reviewCycle: number;
  decisions: ReviewDecision[];
};

export type WriteAgentContractInput = {
  workspacePath: string;
  workflowName: string;
  agentName: string;
  agent: AgentConfig;
  issue: Issue;
  issueContext?: IssueContext;
  patchDiff?: string;
  builderCycle?: number;
  reviewFeedback?: BuilderReviewFeedback;
};

export type AgentContractFiles = {
  directory: string;
  issuePath: string;
  instructionsPath: string;
  instructions: string;
  resultPath: string;
  lastMessagePath: string;
  outputSchemaPath?: string;
  stdoutLogPath: string;
  stderrLogPath: string;
};

export function isReviewerAgent(agent: AgentConfig, agentName: string): boolean {
  return agent.goal === "review_patch" || agentName.toLowerCase().includes("review");
}

export function resolveAgentContractPaths(input: {
  directory: string;
  agentName: string;
  agent: AgentConfig;
  builderCycle?: number;
}): Pick<AgentContractFiles, "resultPath" | "lastMessagePath" | "outputSchemaPath" | "stdoutLogPath" | "stderrLogPath"> {
  const reviewer = isReviewerAgent(input.agent, input.agentName);
  const basename = reviewer ? `review.${sanitizeAgentName(input.agentName)}` : resolveBuilderBasename(input.builderCycle);

  return {
    resultPath: join(input.directory, `${basename}.result.json`),
    lastMessagePath: join(input.directory, `${basename}.last-message.md`),
    outputSchemaPath: reviewer ? join(input.directory, "review.output-schema.json") : undefined,
    stdoutLogPath: join(input.directory, `${basename}.stdout.log`),
    stderrLogPath: join(input.directory, `${basename}.stderr.log`),
  };
}

function sanitizeAgentName(agentName: string): string {
  return agentName.replace(/[^a-zA-Z0-9._-]+/g, "-");
}

function resolveBuilderBasename(builderCycle?: number): string {
  if (!builderCycle || builderCycle <= 1) {
    return "builder";
  }

  return `builder.cycle-${builderCycle}`;
}

export function buildIssueContext(issue: Issue): IssueContext {
  const targetHints = extractTargetHints(issue);
  return {
    issueMarkdown: renderIssue(issue, targetHints),
    targetHints,
    compactSummary: renderCompactIssueSummary(issue, targetHints),
  };
}

export async function writeAgentContract(input: WriteAgentContractInput): Promise<AgentContractFiles> {
  const directory = join(input.workspacePath, ".autohealer");
  const issuePath = join(directory, "issue.md");
  const instructionsPath = join(directory, "instructions.md");
  const issueContext = input.issueContext ?? buildIssueContext(input.issue);
  const isReviewer = isReviewerAgent(input.agent, input.agentName);
  const contractPaths = resolveAgentContractPaths({
    directory,
    agentName: input.agentName,
    agent: input.agent,
    builderCycle: input.builderCycle,
  });
  const { resultPath, lastMessagePath, outputSchemaPath, stdoutLogPath, stderrLogPath } = contractPaths;
  const snippetRequests = isReviewer ? [] : collectSnippetRequests(input.issue, issueContext.targetHints);
  const sourceSnippets = isReviewer
    ? ""
    : snippetRequests.length === 0
      ? "No source snippets were available."
      : await loadSourceSnippets(input.workspacePath, snippetRequests);
  const instructions = isReviewer
    ? renderReviewInstructions(input, resultPath, issueContext, input.patchDiff ?? "")
    : renderBuilderInstructions(input, resultPath, issueContext, sourceSnippets, input.reviewFeedback);

  await mkdir(directory, { recursive: true });
  await writeFile(issuePath, issueContext.issueMarkdown, "utf8");

  if (isReviewer && input.patchDiff) {
    await writeFile(join(directory, "patch.diff"), input.patchDiff, "utf8");
    await writeFile(contractPaths.outputSchemaPath!, `${JSON.stringify(reviewOutputSchema, null, 2)}\n`, "utf8");
  }

  await writeFile(instructionsPath, instructions, "utf8");

  return {
    directory,
    issuePath,
    instructionsPath,
    instructions,
    resultPath,
    lastMessagePath,
    outputSchemaPath,
    stdoutLogPath,
    stderrLogPath,
  };
}

function renderIssue(issue: Issue, targetHints: string[]): string {
  const lines = [
    "# Issue",
    "",
    `Provider: ${issue.provider}`,
    `ID: ${issue.id}`,
    `Title: ${issue.title}`,
  ];

  if (issue.url) {
    lines.push(`URL: ${issue.url}`);
  }

  if (issue.level) {
    lines.push(`Level: ${issue.level}`);
  }

  if (issue.culprit) {
    lines.push(`Culprit: ${issue.culprit}`);
  }

  if (targetHints.length > 0) {
    lines.push("", "## Likely Target Files", "");
    for (const hint of targetHints) {
      lines.push(`- ${hint}`);
    }
  }

  if (issue.stacktrace) {
    lines.push("", "## Stacktrace", "", "```text", truncateStacktrace(issue.stacktrace), "```");
  }

  const conversationMarkdown =
    typeof issue.metadata.conversationMarkdown === "string" ? issue.metadata.conversationMarkdown : undefined;

  if (conversationMarkdown) {
    lines.push("", "## Support conversation", "", conversationMarkdown);
  }

  return `${lines.join("\n")}\n`;
}

function renderCompactIssueSummary(issue: Issue, targetHints: string[]): string {
  const lines = [
    `Title: ${issue.title}`,
    `ID: ${issue.id}`,
  ];

  if (issue.culprit) {
    lines.push(`Culprit: ${issue.culprit}`);
  }

  if (targetHints.length > 0) {
    lines.push(`Likely files: ${targetHints.slice(0, COMPACT_TARGET_HINTS).join(", ")}`);
  }

  if (issue.stacktrace) {
    lines.push("", "Stacktrace (top frames):", truncateStacktrace(issue.stacktrace, 8));
  }

  return lines.join("\n");
}

function renderBuilderInstructions(
  input: WriteAgentContractInput,
  resultPath: string,
  issueContext: IssueContext,
  sourceSnippets: string,
  reviewFeedback?: BuilderReviewFeedback,
): string {
  const targetFiles = issueContext.targetHints.slice(0, COMPACT_TARGET_HINTS);

  return `# Autohealer Agent Instructions

Workflow: ${input.workflowName}
Agent: ${input.agentName}
Goal: ${input.agent.goal}

You are running inside an isolated git worktree.

## Issue Summary

${issueContext.compactSummary}

${renderBuilderReviewFeedback(reviewFeedback)}

## Source Snippets

${sourceSnippets}

${targetFiles.length > 0 ? `Target files:\n${targetFiles.map((hint) => `- ${hint}`).join("\n")}` : "Use the stacktrace above before searching elsewhere."}

Rules:
- Fix only the issue described in this prompt.
- Use the source snippets above as the primary context for the fix.
- Do not read other files unless the fix is blocked by missing context in the snippets.
- Do not broadly explore the repository.
- Do not run tests, \`composer\`, \`npm\`, \`php artisan\`, or other expensive shell commands unless they are strictly required to produce the fix.
- Do not refactor unrelated code.
- Prefer one targeted patch over broad changes.
- Preserve existing functionality.
- Do not commit, push, or modify unrelated files.
- Do not print secrets or environment values.
- Keep your final response direct and concise.
- Modify source files as needed to fix the issue.
- Do not add or update tests unless the issue clearly requires a test change to be valid.
- Return status "fixed" if you believe the issue is fixed.

When finished, write a JSON result file to:

${resultPath}

Expected JSON shape:

\`\`\`json
{
  "status": "fixed",
  "summary": "Short description of the result",
  "required_changes": [],
  "notes": []
}
\`\`\`
`;
}

function renderBuilderReviewFeedback(reviewFeedback?: BuilderReviewFeedback): string {
  if (!reviewFeedback || reviewFeedback.decisions.length === 0) {
    return "";
  }

  const lines = [
    "## Review Feedback",
    "",
    `The previous patch did not pass review (cycle ${reviewFeedback.reviewCycle}). Update the existing changes to address every required change below.`,
    "",
  ];

  for (const [index, decision] of reviewFeedback.decisions.entries()) {
    lines.push(`### Reviewer ${index + 1} — ${decision.status}`, "");
    lines.push(decision.summary);

    if (decision.requiredChanges.length > 0) {
      lines.push("", "Required changes:");
      for (const requiredChange of decision.requiredChanges) {
        lines.push(`- ${requiredChange}`);
      }
    }

    lines.push("");
  }

  lines.push(
    "Rules for this revision:",
    "- Apply only the review feedback above on top of the current worktree changes.",
    "- Do not undo unrelated parts of the patch unless required by the review.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function renderReviewInstructions(
  input: WriteAgentContractInput,
  resultPath: string,
  issueContext: IssueContext,
  patchDiff: string,
): string {
  const patchSummary = buildReviewPatchSummary(patchDiff);

  return `# Autohealer Review Instructions

Workflow: ${input.workflowName}
Agent: ${input.agentName}
Goal: ${input.agent.goal}

## Issue Summary

${issueContext.compactSummary}

## Patch Summary

${patchSummary}

Rules:
- Review only the patch summary above and .autohealer/patch.diff.
- Do not modify source files.
- Do not run tests, installs, or broad repository searches.
- Do not explore unrelated files.
- Return status "approved", "rejected", or "needs_changes".
- Do not reuse the builder result file.
- Your final response must be a single JSON object matching the shape below (Codex captures it as the last message).

If the sandbox allows file writes, you may also write the same JSON to:

${resultPath}

Expected JSON shape:

\`\`\`json
{
  "status": "approved",
  "summary": "Short description of the result",
  "required_changes": [],
  "notes": []
}
\`\`\`
`;
}

export function buildReviewPatchSummary(patchDiff: string): string {
  const statLines = patchDiff
    .split("\n")
    .filter((line) => line.startsWith("diff --git ") || line.startsWith("+++ ") || line.startsWith("--- "))
    .slice(0, 12);

  const excerpt = truncateDiff(patchDiff, REVIEW_DIFF_MAX_BYTES);

  if (statLines.length === 0) {
    return excerpt;
  }

  return `${statLines.join("\n")}\n\n${excerpt}`;
}

function truncateStacktrace(stacktrace: string, maxLines = STACKTRACE_MAX_LINES): string {
  const lines = stacktrace.split("\n");

  if (lines.length <= maxLines) {
    return stacktrace;
  }

  return `${lines.slice(0, maxLines).join("\n")}\n... truncated`;
}

function truncateDiff(diff: string, maxBytes: number): string {
  if (Buffer.byteLength(diff, "utf8") <= maxBytes) {
    return diff;
  }

  let truncated = "";

  for (const line of diff.split("\n")) {
    const next = truncated.length === 0 ? line : `${truncated}\n${line}`;
    if (Buffer.byteLength(next, "utf8") > maxBytes) {
      break;
    }
    truncated = next;
  }

  return `${truncated}\n... patch truncated`;
}
