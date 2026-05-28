import { describe, expect, it } from "vitest";
import { detectInlineSecrets } from "../../src/config/detect-inline-secrets.js";

describe("detectInlineSecrets", () => {
  it("flags likely inline tokens but allows env references", () => {
    const findings = detectInlineSecrets({
      defaults: {
        github_token: "ghp_1234567890123456789012345678901234567890",
        sentry_token: "${SENTRY_TOKEN}",
      },
    });

    expect(findings.some((finding) => finding.includes("defaults.github_token"))).toBe(true);
    expect(findings.some((finding) => finding.includes("sentry_token"))).toBe(false);
  });
});
