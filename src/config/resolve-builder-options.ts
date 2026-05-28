import type { AutohealerConfig, WorkflowConfig } from "./schema.js";

export type BuilderStrategy = "race" | "sequential";

export type ResolvedBuilderOptions = {
  strategy: BuilderStrategy;
  maxConcurrentAgents?: number;
};

export function resolveBuilderOptions(
  workflow: WorkflowConfig,
  defaults: AutohealerConfig["defaults"],
): ResolvedBuilderOptions {
  return {
    strategy: workflow.builder_strategy ?? defaults.builder_strategy ?? "race",
    maxConcurrentAgents: workflow.max_concurrent_agents ?? defaults.max_concurrent_agents,
  };
}
