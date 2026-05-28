import { describe, expect, it } from "vitest";
import { selectPatchCandidate, type PatchCandidate } from "../../src/review/patch-selection.js";

function candidate(overrides: Partial<PatchCandidate>): PatchCandidate {
  return {
    agentName: "builder",
    instance: 1,
    workspacePath: "/tmp/workspace",
    branchName: "autohealer/backend/123/builder-1",
    exitCode: 0,
    hasChanges: true,
    validationPassed: true,
    diff: "small",
    completedOrder: 1,
    ...overrides,
  };
}

describe("selectPatchCandidate", () => {
  it("selects the smallest valid candidate", () => {
    const result = selectPatchCandidate([
      candidate({
        instance: 1,
        diff: "large diff with more bytes",
        completedOrder: 1,
      }),
      candidate({
        instance: 2,
        diff: "small",
        completedOrder: 2,
      }),
    ]);

    expect(result).toEqual({
      ok: true,
      candidate: expect.objectContaining({
        instance: 2,
      }),
    });
  });

  it("uses completion order as a tie-breaker", () => {
    const result = selectPatchCandidate([
      candidate({
        instance: 2,
        diff: "same",
        completedOrder: 2,
      }),
      candidate({
        instance: 1,
        diff: "same",
        completedOrder: 1,
      }),
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.candidate.instance).toBe(1);
    }
  });

  it("ignores cancelled candidates", () => {
    const result = selectPatchCandidate([
      candidate({
        instance: 1,
        cancelled: true,
        exitCode: 0,
        hasChanges: true,
      }),
      candidate({
        instance: 2,
        diff: "small",
        completedOrder: 2,
      }),
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.candidate.instance).toBe(2);
    }
  });

  it("rejects candidates with failed agents, no changes, or failed validation", () => {
    const validationFailed = candidate({
      validationPassed: false,
    });
    const result = selectPatchCandidate([
      candidate({
        exitCode: 1,
      }),
      candidate({
        hasChanges: false,
      }),
      validationFailed,
    ]);

    expect(result).toEqual({
      ok: false,
      reason: "No builder candidate exited successfully with changes.",
    });
  });
});
