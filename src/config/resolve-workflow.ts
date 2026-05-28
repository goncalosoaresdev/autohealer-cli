import type { AutohealerConfig, WorkflowConfig } from "./schema.js";

export type ResolveWorkflowResult =
  | {
      ok: true;
      workflow: WorkflowConfig;
    }
  | {
      ok: false;
      availableWorkflows: string[];
    };

/** Apply workflow-level defaults (e.g. GitHub Issues repo name from code repo). */
export function normalizeWorkflow(workflow: WorkflowConfig): WorkflowConfig {
  if (workflow.issue.provider === "github" && !workflow.issue.name) {
    return {
      ...workflow,
      issue: {
        ...workflow.issue,
        name: workflow.repo.name,
      },
    };
  }

  return workflow;
}

export function resolveWorkflow(config: AutohealerConfig, workflowName: string): ResolveWorkflowResult {
  const workflow = config.workflows[workflowName];

  if (!workflow) {
    return {
      ok: false,
      availableWorkflows: Object.keys(config.workflows).sort(),
    };
  }

  return {
    ok: true,
    workflow: normalizeWorkflow(workflow),
  };
}
