import { describe, expect, it } from "vitest";
import { resolveCliSubcommand, shouldRunUpdateHintOnInit } from "../../src/update/hint.js";

describe("update hint initialization", () => {
  it("resolves subcommands from argv", () => {
    expect(resolveCliSubcommand(["node", "autohealer", "doctor"])).toBe("doctor");
    expect(resolveCliSubcommand(["node", "autohealer", "--help"])).toBeUndefined();
    expect(resolveCliSubcommand(["node", "autohealer", "run", "--config", "autohealer.yml"])).toBe("run");
  });

  it("runs on root initialization but not during update", () => {
    expect(shouldRunUpdateHintOnInit(["node", "autohealer"])).toBe(true);
    expect(shouldRunUpdateHintOnInit(["node", "autohealer", "--version"])).toBe(true);
    expect(shouldRunUpdateHintOnInit(["node", "autohealer", "--help"])).toBe(true);
    expect(shouldRunUpdateHintOnInit(["node", "autohealer", "update"])).toBe(false);
    expect(shouldRunUpdateHintOnInit(["node", "autohealer", "update", "--check"])).toBe(false);
  });

  it("can be disabled with AUTOHEALER_SKIP_UPDATE_CHECK=1", () => {
    const previous = process.env.AUTOHEALER_SKIP_UPDATE_CHECK;
    process.env.AUTOHEALER_SKIP_UPDATE_CHECK = "1";

    expect(shouldRunUpdateHintOnInit(["node", "autohealer", "doctor"])).toBe(false);

    if (previous === undefined) {
      delete process.env.AUTOHEALER_SKIP_UPDATE_CHECK;
    } else {
      process.env.AUTOHEALER_SKIP_UPDATE_CHECK = previous;
    }
  });
});
