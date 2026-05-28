export function buildCursorAgentArgs(isReviewer: boolean): string[] {
  const args = ["--print", "--trust", "--output-format", "json"];

  if (isReviewer) {
    args.push("--mode", "plan");
  } else {
    args.push("--force");
  }

  return args;
}

export function extractCursorPrintOutput(stdout: string): string | undefined {
  const trimmed = stdout.trim();

  if (!trimmed) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;

    if (typeof parsed.result === "string" && parsed.result.trim()) {
      return parsed.result.trim();
    }

    if (typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message.trim();
    }
  } catch {
    // Fall back to raw stdout below.
  }

  return trimmed;
}
