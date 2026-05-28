import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { runCommand } from "../../src/utils/command.js";

describe("runCommand", () => {
  it("kills the child process when the abort signal fires", async () => {
    const controller = new AbortController();
    const child = spawn("sleep", ["30"]);
    const pid = child.pid;

    expect(pid).toBeGreaterThan(0);

    setTimeout(() => controller.abort(), 50);

    const result = await runCommand("sleep", ["30"], {
      signal: controller.signal,
    });

    expect(result.killed).toBe(true);
    expect(result.exitCode).toBeNull();
  });
});
