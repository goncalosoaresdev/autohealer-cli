export function buildOpencodeAgentArgs(isReviewer: boolean): string[] {
  const args = ["run", "--format", "json"];

  if (isReviewer) {
    args.push("--agent", "plan");
  } else {
    args.push("--dangerously-skip-permissions");
  }

  return args;
}

export function extractOpencodePrintOutput(stdout: string): string | undefined {
  const lines = stdout.split("\n").filter((line) => line.trim().length > 0);
  let lastText: string | undefined;

  for (const line of lines) {
    try {
      const event = JSON.parse(line) as {
        type?: string;
        part?: {
          text?: string;
        };
      };

      if (event.type === "text" && typeof event.part?.text === "string" && event.part.text.trim()) {
        lastText = event.part.text.trim();
      }
    } catch {
      // Ignore non-JSON lines.
    }
  }

  return lastText;
}
