import { describe, expect, it } from "vitest";
import { normalizeWorkflow } from "../../src/config/resolve-workflow.js";

describe("normalizeWorkflow", () => {
  it("defaults GitHub Issues repo name from workflow repo", () => {
    const workflow = normalizeWorkflow({
      repo: { provider: "github", name: "my-org/backend-api" },
      issue: {
        provider: "github",
        run_label: "autohealer",
      },
      agents: ["builder"],
      notify: { discord: { webhook_url: "https://discord.example/webhook" } },
    });

    expect(workflow.issue.provider === "github" && workflow.issue.name).toBe("my-org/backend-api");
  });

  it("keeps explicit GitHub Issues repo name", () => {
    const workflow = normalizeWorkflow({
      repo: { provider: "github", name: "my-org/backend-api" },
      issue: {
        provider: "github",
        name: "other-org/issues-repo",
        run_label: "autohealer",
      },
      agents: ["builder"],
      notify: { discord: { webhook_url: "https://discord.example/webhook" } },
    });

    expect(workflow.issue.provider === "github" && workflow.issue.name).toBe("other-org/issues-repo");
  });
});
