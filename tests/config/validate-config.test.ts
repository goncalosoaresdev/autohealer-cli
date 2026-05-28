import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/load-config.js";

describe("loadConfig", () => {
  it("loads YAML, interpolates env, and validates config", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-"));
    const path = join(dir, "autohealer.yml");

    await writeFile(
      path,
      `
version: 1
defaults:
  github_token: \${GITHUB_TOKEN}
  sentry_token: \${SENTRY_TOKEN}
agents:
  builder:
    type: codex
    goal: fix_issue
workflows:
  backend:
    issue:
      provider: sentry
      org: my-org
      project: backend-api
    repo:
      provider: github
      name: my-org/backend-api
    agents:
      - builder
    notify:
      discord:
        webhook_url: \${DISCORD_WEBHOOK_URL}
`,
      "utf8",
    );

    const config = await loadConfig(path, {
      env: {
        GITHUB_TOKEN: "github-token",
        SENTRY_TOKEN: "sentry-token",
        DISCORD_WEBHOOK_URL: "discord-url",
      },
    });

    expect(config.defaults.github_token).toBe("github-token");
    expect(config.agents.builder.instances).toBe(1);
    expect(config.workflows.backend.notify.discord?.webhook_url).toBe("discord-url");
  });
});
