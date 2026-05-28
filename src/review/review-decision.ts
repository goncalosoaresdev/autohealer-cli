export type ReviewStatus = "approved" | "rejected" | "needs_changes";

export type ReviewDecision = {
  status: ReviewStatus;
  summary: string;
  requiredChanges: string[];
};

export function parseReviewDecision(value: unknown): ReviewDecision {
  return parseReviewResult(value).decision;
}

export type ParseReviewResultContext = {
  exitCode?: number | null;
  stderr?: string;
  stdout?: string;
};

export type ParseReviewResultSource = "result" | "last_message" | "agent_output" | "missing";

export function parseReviewResult(
  resultJson: unknown,
  lastMessage?: string,
  context: ParseReviewResultContext = {},
): {
  decision: ReviewDecision;
  source: ParseReviewResultSource;
} {
  const fromResult = tryParseReviewDecision(resultJson);

  if (fromResult) {
    return {
      decision: fromResult,
      source: "result",
    };
  }

  const fromLastMessage = tryParseReviewDecision(parseJsonCandidate(lastMessage));

  if (fromLastMessage) {
    return {
      decision: fromLastMessage,
      source: "last_message",
    };
  }

  const fromAgentOutput = tryParseReviewDecision(
    extractReviewJsonFromAgentOutput(context.stderr, context.stdout),
  );

  if (fromAgentOutput) {
    return {
      decision: fromAgentOutput,
      source: "agent_output",
    };
  }

  if (isRecord(resultJson) && resultJson.status === "fixed") {
    return {
      decision: rejected(
        'Reviewer did not write review output. Found stale builder result with status "fixed"; expected "approved", "rejected", or "needs_changes".',
      ),
      source: "missing",
    };
  }

  if (typeof context.exitCode === "number" && context.exitCode !== 0) {
    return {
      decision: rejected(describeOperationalReviewFailure(context.stderr, context.exitCode)),
      source: "missing",
    };
  }

  return {
    decision: rejected("Reviewer did not write a valid review result."),
    source: "missing",
  };
}

function describeOperationalReviewFailure(stderr: string | undefined, exitCode: number): string {
  const schemaError = stderr?.match(/"message":\s*"([^"]+)"/)?.[1];

  if (schemaError?.includes("invalid_json_schema")) {
    return "Reviewer failed because Codex rejected the review output schema.";
  }

  if (schemaError) {
    return `Reviewer failed: ${schemaError}`;
  }

  const compact = stderr
    ?.split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("ERROR:") || line.includes("error"))
    .slice(-1)[0];

  if (compact) {
    return `Reviewer exited with code ${exitCode}. ${compact}`;
  }

  return `Reviewer exited with code ${exitCode}.`;
}

export function reviewPassed(decisions: ReviewDecision[]): boolean {
  return decisions.length > 0 && decisions.every((decision) => decision.status === "approved");
}

function tryParseReviewDecision(value: unknown): ReviewDecision | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const status = parseStatus(value.status);

  if (!status) {
    return undefined;
  }

  return {
    status,
    summary: typeof value.summary === "string" ? value.summary : "",
    requiredChanges: Array.isArray(value.required_changes)
      ? value.required_changes.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function parseStatus(value: unknown): ReviewStatus | undefined {
  if (value === "approved" || value === "rejected" || value === "needs_changes") {
    return value;
  }

  return undefined;
}

function extractReviewJsonFromAgentOutput(stderr?: string, stdout?: string): unknown {
  for (const text of [stderr, stdout]) {
    if (!text) {
      continue;
    }

    for (const line of text.split("\n").reverse()) {
      const trimmed = line.trim();

      if (!trimmed.startsWith("{") || !trimmed.includes('"status"')) {
        continue;
      }

      const parsed = parseJsonCandidate(trimmed);

      if (tryParseReviewDecision(parsed)) {
        return parsed;
      }
    }

    const parsed = parseJsonCandidate(text);

    if (tryParseReviewDecision(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function parseJsonCandidate(value?: string): unknown {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);

    if (!match) {
      return undefined;
    }

    try {
      return JSON.parse(match[0]) as unknown;
    } catch {
      return undefined;
    }
  }
}

function rejected(summary: string): ReviewDecision {
  return {
    status: "rejected",
    summary,
    requiredChanges: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
