import { describe, expect, it } from "vitest";
import { collectNotificationRunSecrets } from "../../src/notifications/registry.js";
import { collectIssueRunSecrets } from "../../src/providers/issue-service.js";
import { collectRunSecrets } from "../../src/utils/collect-secrets.js";
import { redactFailureNotice } from "../../src/utils/redact-notice.js";

describe("collectRunSecrets", () => {
  it("collects repo and provider/notification secrets via extraSecrets", () => {
    const secrets = collectRunSecrets({
      extraSecrets: [
        "gh-secret",
        "sentry-secret",
        "https://discord.com/api/webhooks/123456/abcdef",
        "abcdef",
        "123456789:ABCDEF",
      ],
    });

    expect(secrets).toEqual([
      "gh-secret",
      "sentry-secret",
      "https://discord.com/api/webhooks/123456/abcdef",
      "abcdef",
      "123456789:ABCDEF",
    ]);
  });
});

describe("provider and notification secret collectors", () => {
  it("collects Sentry and Discord issue credentials from workflow config", () => {
    expect(
      collectIssueRunSecrets(
        {
          issue: { provider: "sentry", org: "o", project: "p", token: "sentry-token" },
          repo: { provider: "github", name: "o/p" },
          agents: ["builder"],
          notify: { discord: { webhook_url: "https://discord.example/webhook" } },
          cleanup_after_success: false,
        },
        { max_review_cycles: 3, agent_timeout_seconds: 1800, validation_timeout_seconds: 600 },
      ),
    ).toEqual(["sentry-token"]);
  });

  it("collects notification channel secrets from notify config", () => {
    expect(
      collectNotificationRunSecrets({
        discord: { webhook_url: "https://discord.com/api/webhooks/123456/abcdef" },
        telegram: { bot_token: "123456789:ABCDEF", chat_id: "1" },
      }),
    ).toEqual([
      "https://discord.com/api/webhooks/123456/abcdef",
      "abcdef",
      "123456789:ABCDEF",
    ]);
  });
});

describe("redactFailureNotice", () => {
  it("redacts secrets from failure notification content", () => {
    const notice = redactFailureNotice(
      {
        reason: "Validation failed with token gh-secret",
        details: [
          {
            name: "Output",
            value: "Bearer sentry-secret",
          },
        ],
      },
      ["gh-secret", "sentry-secret"],
    );

    expect(notice.reason).toBe("Validation failed with token <redacted>");
    expect(notice.details?.[0]?.value).toBe("Bearer <redacted>");
  });
});
