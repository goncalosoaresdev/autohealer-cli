import { describe, expect, it } from "vitest";
import { autohealerConfigSchema } from "../../src/config/schema.js";

const baseConfig = {
  version: 1,
  defaults: {
    github_token: "github-token",
    sentry_token: "sentry-token",
  },
  agents: {
    builder: {
      type: "codex",
      goal: "fix_issue",
      instances: 2,
    },
  },
  workflows: {
    backend: {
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
    },
  },
};

describe("autohealerConfigSchema", () => {
  it("accepts a valid workflow-first config", () => {
    const result = autohealerConfigSchema.parse(baseConfig);

    expect(result.agents.builder.instances).toBe(2);
    expect(result.defaults.max_review_cycles).toBe(3);
  });

  it("accepts optional Sentry issue watch settings", () => {
    const config: Record<string, unknown> = structuredClone(baseConfig);
    const backend = (config.workflows as Record<string, Record<string, unknown>>).backend;
    backend.issue = {
      ...(backend.issue as Record<string, unknown>),
      watch: {
        interval_seconds: 120,
        query: "is:unresolved level:error",
        limit: 5,
        in_progress_stale_minutes: 30,
      },
    };

    const result = autohealerConfigSchema.parse(config);

    expect(result.workflows.backend.issue.watch).toEqual({
      interval_seconds: 120,
      query: "is:unresolved level:error",
      limit: 5,
      in_progress_stale_minutes: 30,
    });
  });

  it("accepts workflow validation commands", () => {
    const config: Record<string, any> = structuredClone(baseConfig);
    config.workflows.backend.validation = {
      commands: ["npm test", "npm run lint"],
    };

    const result = autohealerConfigSchema.parse(config);

    expect(result.workflows.backend.validation?.commands).toEqual(["npm test", "npm run lint"]);
  });

  it("defaults agent instances to one", () => {
    const config = structuredClone(baseConfig);
    delete (config.agents.builder as { instances?: number }).instances;

    const result = autohealerConfigSchema.parse(config);

    expect(result.agents.builder.instances).toBe(1);
  });

  it("accepts fallback agent provider types", () => {
    const config: Record<string, any> = structuredClone(baseConfig);
    config.agents.builder.fallback = "claude";

    const result = autohealerConfigSchema.parse(config);

    expect(result.agents.builder.fallback).toBe("claude");
  });

  it("accepts cursor as an agent provider", () => {
    const config: Record<string, any> = structuredClone(baseConfig);
    config.agents.builder.type = "cursor";
    config.agents.builder.fallback = "codex";

    const result = autohealerConfigSchema.parse(config);

    expect(result.agents.builder.type).toBe("cursor");
    expect(result.agents.builder.fallback).toBe("codex");
  });

  it("accepts opencode and gemini as agent providers", () => {
    const config: Record<string, any> = structuredClone(baseConfig);
    config.agents.builder.type = "opencode";
    config.agents.reviewer = {
      type: "gemini",
      goal: "review_patch",
      instances: 1,
    };
    config.workflows.backend.agents = ["builder", "reviewer"];

    const result = autohealerConfigSchema.parse(config);

    expect(result.agents.builder.type).toBe("opencode");
    expect(result.agents.reviewer.type).toBe("gemini");
  });

  it("accepts copilot as an agent provider and fallback", () => {
    const config: Record<string, any> = structuredClone(baseConfig);
    config.agents.builder.type = "copilot";
    config.agents.builder.fallback = "codex";

    const result = autohealerConfigSchema.parse(config);

    expect(result.agents.builder.type).toBe("copilot");
    expect(result.agents.builder.fallback).toBe("codex");
  });

  it("accepts discord forum issue provider config", () => {
    const config: Record<string, unknown> = structuredClone(baseConfig);
    const backend = (config.workflows as Record<string, Record<string, unknown>>).backend;
    backend.issue = {
      provider: "discord",
      guild_id: "123456789012345678",
      forum_channel_id: "987654321098765432",
      run_tag: "autohealer",
      watch: {
        interval_seconds: 120,
        limit: 5,
      },
    };

    const result = autohealerConfigSchema.parse(config);

    expect(result.workflows.backend.issue.provider).toBe("discord");
    if (result.workflows.backend.issue.provider === "discord") {
      expect(result.workflows.backend.issue.run_tag).toBe("autohealer");
    }
  });

  it("accepts telegram-only notification config", () => {
    const config: Record<string, unknown> = structuredClone(baseConfig);
    const backend = (config.workflows as Record<string, Record<string, unknown>>).backend;
    backend.notify = {
      telegram: {
        bot_token: "123456789:ABCDEF",
        chat_id: "-1001234567890",
      },
    };

    const result = autohealerConfigSchema.parse(config);

    expect(result.workflows.backend.notify.telegram?.chat_id).toBe("-1001234567890");
  });

  it("accepts teams-only notification config", () => {
    const config: Record<string, unknown> = structuredClone(baseConfig);
    const backend = (config.workflows as Record<string, Record<string, unknown>>).backend;
    backend.notify = {
      teams: {
        webhook_url: "https://teams.example/webhook",
      },
    };

    const result = autohealerConfigSchema.parse(config);

    expect(result.workflows.backend.notify.teams?.webhook_url).toBe("https://teams.example/webhook");
  });

  it("rejects workflows without any notifier", () => {
    const config: Record<string, unknown> = structuredClone(baseConfig);
    const backend = (config.workflows as Record<string, Record<string, unknown>>).backend;
    backend.notify = {};

    const result = autohealerConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
  });

  it("rejects workflows that reference unknown agents", () => {
    const config = structuredClone(baseConfig);
    config.workflows.backend.agents = ["missing"];

    const result = autohealerConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('Unknown agent "missing"');
    }
  });

  it("requires repository names to use owner/repo format", () => {
    const config = structuredClone(baseConfig);
    config.workflows.backend.repo.name = "backend-api";

    const result = autohealerConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
  });
});
