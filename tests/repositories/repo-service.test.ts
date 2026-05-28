import { describe, expect, it } from "vitest";
import {
  collectRepoRunSecrets,
  resolveRepoCredentials,
} from "../../src/repositories/repo-service.js";

const defaults = {
  max_review_cycles: 3,
  agent_timeout_seconds: 1800,
  validation_timeout_seconds: 600,
};

describe("repo service", () => {
  it("resolves GitHub credentials from defaults", () => {
    expect(
      resolveRepoCredentials(
        { provider: "github", name: "org/repo" },
        { ...defaults, github_token: "gh-secret" },
      ),
    ).toEqual({ token: "gh-secret" });
  });

  it("resolves Bitbucket credentials and username", () => {
    expect(
      resolveRepoCredentials(
        {
          provider: "bitbucket",
          name: "acme/api",
          token: "bb-token",
          username: "bb-user",
        },
        defaults,
      ),
    ).toEqual({
      token: "bb-token",
      username: "bb-user",
    });
  });

  it("collects Bitbucket token and username for redaction", () => {
    expect(
      collectRepoRunSecrets(
        {
          provider: "bitbucket",
          name: "acme/api",
          token: "bb-token",
          username: "bb-user",
        },
        defaults,
      ),
    ).toEqual(["bb-token", "bb-user"]);
  });
});
