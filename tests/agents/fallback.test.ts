import { describe, expect, it } from "vitest";
import { agentAttempts, shouldRunFallback } from "../../src/agents/fallback.js";

describe("agentAttempts", () => {
  it("returns only the primary agent when no fallback is configured", () => {
    expect(
      agentAttempts("builder", {
        type: "codex",
        goal: "fix_issue",
        instances: 1,
      }),
    ).toEqual([
      {
        label: "builder",
        agent: {
          type: "codex",
          goal: "fix_issue",
          instances: 1,
        },
        isFallback: false,
      },
    ]);
  });

  it("adds fallback provider attempts while preserving role settings", () => {
    expect(
      agentAttempts("builder", {
        type: "codex",
        fallback: "claude",
        goal: "fix_issue",
        instances: 2,
      }),
    ).toEqual([
      {
        label: "builder",
        agent: {
          type: "codex",
          fallback: "claude",
          goal: "fix_issue",
          instances: 2,
        },
        isFallback: false,
      },
      {
        label: "builder:claude",
        agent: {
          type: "claude",
          fallback: undefined,
          goal: "fix_issue",
          instances: 2,
        },
        isFallback: true,
      },
    ]);
  });
});

describe("shouldRunFallback", () => {
  it("falls back on non-zero exit or no changes", () => {
    expect(shouldRunFallback(1, true)).toBe(true);
    expect(shouldRunFallback(0, false)).toBe(true);
    expect(shouldRunFallback(0, true)).toBe(false);
  });
});
