import { describe, expect, it } from "vitest";
import { resolveMaxReviewCycles } from "../../src/config/resolve-max-review-cycles.js";

describe("resolveMaxReviewCycles", () => {
  it("uses workflow override when present", () => {
    expect(
      resolveMaxReviewCycles(
        {
          issue: { provider: "sentry", org: "o", project: "p" },
          repo: { provider: "github", name: "o/r" },
          agents: ["builder"],
          notify: { discord: { webhook_url: "https://example.com" } },
          max_review_cycles: 5,
        },
        { max_review_cycles: 3, agent_timeout_seconds: 1800, validation_timeout_seconds: 600 },
      ),
    ).toBe(5);
  });

  it("falls back to defaults", () => {
    expect(
      resolveMaxReviewCycles(
        {
          issue: { provider: "sentry", org: "o", project: "p" },
          repo: { provider: "github", name: "o/r" },
          agents: ["builder"],
          notify: { discord: { webhook_url: "https://example.com" } },
        },
        { max_review_cycles: 3, agent_timeout_seconds: 1800, validation_timeout_seconds: 600 },
      ),
    ).toBe(3);
  });
});
