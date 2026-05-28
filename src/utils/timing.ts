export type RunTimer = {
  lap: (label: string) => void;
  summary: () => void;
};

export function createRunTimer(log: (message: string) => void): RunTimer {
  const startedAt = Date.now();
  const marks: Array<{ label: string; elapsedMs: number }> = [];

  return {
    lap(label: string) {
      marks.push({
        label,
        elapsedMs: Date.now() - startedAt,
      });
    },
    summary() {
      if (marks.length === 0) {
        return;
      }

      log("");
      log("Timings:");
      for (const mark of marks) {
        log(`  ${mark.label}: ${mark.elapsedMs}ms`);
      }
    },
  };
}
