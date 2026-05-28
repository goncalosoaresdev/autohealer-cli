import type { AutohealerConfig, WorkflowConfig } from "./schema.js";

export type ResolvedTimeouts = {
  agentTimeoutSeconds: number;
  validationTimeoutSeconds: number;
};

export function resolveTimeouts(workflow: WorkflowConfig, defaults: AutohealerConfig["defaults"]): ResolvedTimeouts {
  return {
    agentTimeoutSeconds: workflow.agent_timeout_seconds ?? defaults.agent_timeout_seconds,
    validationTimeoutSeconds:
      workflow.validation_timeout_seconds ?? defaults.validation_timeout_seconds,
  };
}
