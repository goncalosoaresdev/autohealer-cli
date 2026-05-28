import type { AutohealerConfig, WorkflowConfig } from "./schema.js";

export function resolveMaxReviewCycles(
  workflow: WorkflowConfig,
  defaults: AutohealerConfig["defaults"],
): number {
  return workflow.max_review_cycles ?? defaults.max_review_cycles;
}
