import { describe, expect, it } from "vitest";
import { resolveBuilderOptions } from "../../src/config/resolve-builder-options.js";

const defaults = {
  max_review_cycles: 3,
  agent_timeout_seconds: 1800,
  validation_timeout_seconds: 600,
};

const workflow = {
  issue: { provider: "sentry" as const, org: "o", project: "p" },
  repo: { provider: "github" as const, name: "o/r" },
  agents: ["builder"],
  notify: { discord: { webhook_url: "https://example.com/hook" } },
};

describe("resolveBuilderOptions", () => {
  it("defaults to race without concurrency cap", () => {
    expect(resolveBuilderOptions(workflow, defaults)).toEqual({
      strategy: "race",
      maxConcurrentAgents: undefined,
    });
  });

  it("prefers workflow overrides", () => {
    expect(
      resolveBuilderOptions(
        {
          ...workflow,
          builder_strategy: "sequential",
          max_concurrent_agents: 2,
        },
        defaults,
      ),
    ).toEqual({
      strategy: "sequential",
      maxConcurrentAgents: 2,
    });
  });
});
