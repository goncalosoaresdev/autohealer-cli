import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate-config.js";

describe("validateConfig secret detection", () => {
  it("fails when inline secrets are present in the config file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-validate-"));
    const path = join(dir, "autohealer.yml");

    await writeFile(
      path,
      `
version: 1
defaults:
  github_token: ghp_1234567890123456789012345678901234567890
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
        webhook_url: "https://discord.example/webhooks/1/example"
`,
      "utf8",
    );

    const result = await validateConfig(path);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes("github_token"))).toBe(true);
    }
  });

  it("passes when credentials use env references", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-validate-"));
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

    process.env.GITHUB_TOKEN = "test-github-token";
    process.env.SENTRY_TOKEN = "test-sentry-token";
    process.env.DISCORD_WEBHOOK_URL = "https://discord.example/webhooks/123/token";

    const result = await validateConfig(path);

    expect(result.ok).toBe(true);
  });

  it("fails when an inline Telegram bot token is present", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-validate-"));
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
      telegram:
        bot_token: "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij"
        chat_id: "-1001234567890"
`,
      "utf8",
    );

    process.env.GITHUB_TOKEN = "test-github-token";
    process.env.SENTRY_TOKEN = "test-sentry-token";

    const result = await validateConfig(path);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes("Telegram bot token"))).toBe(true);
    }
  });
});
