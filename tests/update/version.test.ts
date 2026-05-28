import { describe, expect, it } from "vitest";
import { compareVersionTags, normalizeVersionTag, withVersionPrefix } from "../../src/update/version.js";

describe("update version helpers", () => {
  it("normalizes version tags", () => {
    expect(normalizeVersionTag("v1.2.3")).toBe("1.2.3");
    expect(withVersionPrefix("1.2.3")).toBe("v1.2.3");
  });

  it("compares semver tags", () => {
    expect(compareVersionTags("v0.0.5", "v0.0.4")).toBe(1);
    expect(compareVersionTags("v0.0.4", "v0.0.4")).toBe(0);
    expect(compareVersionTags("v0.0.3", "v0.0.4")).toBe(-1);
  });
});
