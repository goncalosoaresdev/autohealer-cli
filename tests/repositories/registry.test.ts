import { describe, expect, it } from "vitest";
import { getRepoProviderDefinition, listRepoProviderDefinitions } from "../../src/repositories/registry.js";

describe("repo provider registry", () => {
  it("registers github and bitbucket providers", () => {
    expect(listRepoProviderDefinitions().map((definition) => definition.id).sort()).toEqual([
      "bitbucket",
      "github",
    ]);
  });

  it("returns provider-specific definitions", () => {
    expect(getRepoProviderDefinition("github").displayName).toBe("GitHub");
    expect(getRepoProviderDefinition("bitbucket").displayName).toBe("Bitbucket");
  });
});
