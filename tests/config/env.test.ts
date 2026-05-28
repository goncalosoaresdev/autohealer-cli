import { describe, expect, it } from "vitest";
import { interpolateEnvDeep } from "../../src/config/env.js";

describe("interpolateEnvDeep", () => {
  it("replaces env references in nested config values", () => {
    const value = {
      defaults: {
        github_token: "${GITHUB_TOKEN}",
      },
      workflows: {
        backend: {
          notify: {
            discord: {
              webhook_url: "${DISCORD_WEBHOOK_URL}",
            },
          },
        },
      },
    };

    const result = interpolateEnvDeep(value, {
      GITHUB_TOKEN: "github-token",
      DISCORD_WEBHOOK_URL: "discord-url",
    });

    expect(result.defaults.github_token).toBe("github-token");
    expect(result.workflows.backend.notify.discord.webhook_url).toBe("discord-url");
  });
});
