export function buildGeminiAgentArgs(isReviewer: boolean): string[] {
  return [
    "--prompt",
    "",
    "--output-format",
    "json",
    "--skip-trust",
    "--approval-mode",
    isReviewer ? "plan" : "yolo",
  ];
}

export function extractGeminiPrintOutput(stdout: string): string | undefined {
  const trimmed = stdout.trim();

  if (!trimmed) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;

    if (typeof parsed.response === "string" && parsed.response.trim()) {
      return parsed.response.trim();
    }
  } catch {
    // Fall back to raw stdout below.
  }

  return trimmed;
}
