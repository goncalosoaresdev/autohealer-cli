import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveInstalledBundleRoot } from "../../src/update/install-root.js";

describe("resolveInstalledBundleRoot", () => {
  it("detects install layout from argv", () => {
    const bundleRoot = "/Users/test/.autohealer/install/v0.0.4-darwin-arm64";

    expect(
      resolveInstalledBundleRoot(`${bundleRoot}/dist/cli.js`),
    ).toBe(resolve(bundleRoot));
  });

  it("returns null for non-installed invocations", () => {
    expect(resolveInstalledBundleRoot("/Users/test/Projects/autohealer/cli/dist/cli.js")).toBeNull();
  });
});
