export function buildCopilotAgentArgs(isReviewer: boolean, prompt: string): string[] {
  const args = ["-p", prompt, "-s", "--no-ask-user"];

  if (isReviewer) {
    args.push("--mode", "plan");
  } else {
    args.push("--allow-tool=write,shell");
  }

  return args;
}

export function extractCopilotPrintOutput(stdout: string): string | undefined {
  const trimmed = stdout.trim();

  if (!trimmed) {
    return undefined;
  }

  return trimmed;
}
