import { describe, expect, it } from "vitest";
import { listIssueProviderDefinitions } from "../../src/providers/registry.js";
import { listNotificationChannelDefinitions } from "../../src/notifications/registry.js";

describe("provider registry", () => {
  it("registers all supported issue providers", () => {
    expect(listIssueProviderDefinitions().map((definition) => definition.id).sort()).toEqual([
      "discord",
      "github",
      "jira",
      "sentry",
    ]);
  });
});

describe("notification channel registry", () => {
  it("registers all supported notification channels", () => {
    expect(listNotificationChannelDefinitions().map((channel) => channel.id).sort()).toEqual([
      "discord",
      "teams",
      "telegram",
    ]);
  });
});
