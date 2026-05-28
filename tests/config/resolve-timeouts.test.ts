import { describe, expect, it } from "vitest";
import { resolveTimeouts } from "../../src/config/resolve-timeouts.js";
import type { WorkflowConfig } from "../../src/config/schema.js";

const baseWorkflow: WorkflowConfig = {
  issue: {
    provider: "sentry",
    org: "my-org",
    project: "backend-api",
  },
  repo: {
    provider: "github",
    name: "my-org/backend-api",
  },
  agents: ["builder"],
  notify: {
    discord: {
      webhook_url: "https://discord.example/webhook",
    },
  },
  cleanup_after_success: false,
};

describe("resolveTimeouts", () => {
  it("uses workflow overrides when set", () => {
    expect(
      resolveTimeouts(
        {
          ...baseWorkflow,
          agent_timeout_seconds: 900,
          validation_timeout_seconds: 120,
        },
        {
          max_review_cycles: 3,
          agent_timeout_seconds: 1800,
          validation_timeout_seconds: 600,
        },
      ),
    ).toEqual({
      agentTimeoutSeconds: 900,
      validationTimeoutSeconds: 120,
    });
  });

  it("falls back to defaults", () => {
    expect(
      resolveTimeouts(baseWorkflow, {
        max_review_cycles: 3,
        agent_timeout_seconds: 1800,
        validation_timeout_seconds: 600,
      }),
    ).toEqual({
      agentTimeoutSeconds: 1800,
      validationTimeoutSeconds: 600,
    });
  });
});
