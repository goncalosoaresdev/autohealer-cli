import { describe, expect, it } from "vitest";
import { createAgentConcurrencyLimiter } from "../../src/utils/agent-concurrency.js";

describe("createAgentConcurrencyLimiter", () => {
  it("limits concurrent tasks", async () => {
    const limiter = createAgentConcurrencyLimiter(2);
    let active = 0;
    let maxActive = 0;

    const task = async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
    };

    await Promise.all([
      limiter.run(task),
      limiter.run(task),
      limiter.run(task),
      limiter.run(task),
    ]);

    expect(maxActive).toBe(2);
  });
});
