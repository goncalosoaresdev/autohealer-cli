import { describe, expect, it } from "vitest";
import { detectPlatformArch } from "../../src/update/platform.js";

describe("detectPlatformArch", () => {
  it("returns a platform id for supported hosts", () => {
    if (process.platform === "win32") {
      expect(() => detectPlatformArch()).toThrow("Native Windows is not supported");
      return;
    }

    const platform = detectPlatformArch();
    expect(platform.id).toMatch(/^(darwin|linux)-(arm64|x64)$/);
  });
});
