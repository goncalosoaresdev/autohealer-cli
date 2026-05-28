import type { ReviewDecision } from "../review/review-decision.js";
import type { ValidationResult } from "../validation/validation-runner.js";
import type { FailureDetailField, RunFailureNotice } from "./messages.js";

const OUTPUT_TAIL_MAX = 600;

export function buildReviewFailureNotice(input: {
  reviewCyclesUsed: number;
  maxReviewCycles: number;
  decisions: ReviewDecision[];
  reviewerCount: number;
  failureReason?: string;
}): RunFailureNotice {
  const lastDecisions = input.decisions.slice(-Math.max(input.reviewerCount, 1));
  const exhausted = input.reviewCyclesUsed >= input.maxReviewCycles;
  const reason =
    input.failureReason ??
    (exhausted
      ? `Review did not approve the patch after ${input.reviewCyclesUsed}/${input.maxReviewCycles} cycle(s).`
      : "Review rejected the patch.");

  const details: FailureDetailField[] = [
    {
      name: "Review cycles",
      value: `${input.reviewCyclesUsed}/${input.maxReviewCycles}`,
    },
    ...lastDecisions.map((decision, index) => ({
      name: `Reviewer ${index + 1} (${decision.status})`,
      value: formatReviewDecision(decision),
    })),
  ];

  return { reason, details };
}

export function buildValidationFailureNotice(validation: ValidationResult): RunFailureNotice {
  const failed = validation.results.find((result) => result.exitCode !== 0);

  if (!failed) {
    return {
      reason: "Selected candidate failed validation.",
    };
  }

  const output = failed.stderr.trim() || failed.stdout.trim();
  const tail = output ? truncateText(output, OUTPUT_TAIL_MAX) : "No command output was captured.";

  return {
    reason: "Selected candidate failed validation.",
    details: [
      {
        name: "Failed command",
        value: failed.command,
      },
      {
        name: "Exit code",
        value: String(failed.exitCode ?? "unknown"),
      },
      {
        name: "Output (tail)",
        value: tail,
      },
    ],
  };
}

function formatReviewDecision(decision: ReviewDecision): string {
  const lines = [decision.summary];

  if (decision.requiredChanges.length > 0) {
    lines.push("", "Required changes:");
    for (const requiredChange of decision.requiredChanges) {
      lines.push(`• ${requiredChange}`);
    }
  }

  return lines.join("\n");
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(-maxLength)}`;
}
