import { describe, expect, it, vi } from "vitest";
import { runBuilderRace, runBuilderSequential } from "../../src/agents/builder-race.js";
import type { PatchCandidate } from "../../src/review/patch-selection.js";

function candidate(partial: Partial<PatchCandidate> & Pick<PatchCandidate, "agentName" | "instance">): PatchCandidate {
  return {
    workspacePath: `/tmp/${partial.agentName}-${partial.instance}`,
    branchName: `autohealer/${partial.agentName}-${partial.instance}`,
    exitCode: 0,
    hasChanges: true,
    diff: "",
    completedOrder: 1,
    ...partial,
  };
}

describe("runBuilderSequential", () => {
  it("stops after the first validated winner", async () => {
    const runTask = vi.fn(async (task: { key: string }) =>
      candidate({
        agentName: task.key,
        instance: 1,
      }),
    );
    const validateCandidate = vi.fn(async () => true);

    const result = await runBuilderSequential({
      tasks: [{ key: "a" }, { key: "b" }, { key: "c" }],
      runTask,
      validateCandidate,
    });

    expect(runTask).toHaveBeenCalledTimes(1);
    expect(result.speculativeWinner).toBe(true);
    expect(result.selection.ok && result.selection.candidate.agentName).toBe("a");
  });

  it("runs all builders when none validate", async () => {
    const runTask = vi.fn(async (task: { key: string }) =>
      candidate({
        agentName: task.key,
        instance: 1,
        hasChanges: false,
      }),
    );

    const result = await runBuilderSequential({
      tasks: [{ key: "a" }, { key: "b" }],
      runTask,
      validateCandidate: async () => true,
    });

    expect(runTask).toHaveBeenCalledTimes(2);
    expect(result.speculativeWinner).toBe(false);
    expect(result.selection.ok).toBe(false);
  });
});

describe("runBuilderRace", () => {
  it("preserves candidate order by task index when tasks finish out of order", async () => {
    const runTask = vi.fn(async (task: { key: string }) => {
      if (task.key === "slow") {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      return candidate({
        agentName: task.key,
        instance: 1,
        hasChanges: task.key !== "slow",
      });
    });

    const result = await runBuilderRace({
      tasks: [{ key: "slow" }, { key: "fast" }],
      runTask,
      validateCandidate: async () => true,
    });

    expect(result.candidates.map((entry) => entry.agentName)).toEqual(["slow", "fast"]);
  });
});
