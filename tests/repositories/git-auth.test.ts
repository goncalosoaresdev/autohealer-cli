import { describe, expect, it } from "vitest";
import { buildGitAuthArgs, gitAuthSecretValues } from "../../src/repositories/git-auth.js";

describe("git auth helpers", () => {
  it("builds GitHub auth headers with x-access-token", () => {
    const encoded = Buffer.from("x-access-token:gh-secret", "utf8").toString("base64");

    expect(
      buildGitAuthArgs({
        provider: "github",
        token: "gh-secret",
      }),
    ).toEqual(["-c", `http.https://github.com/.extraheader=Authorization: Basic ${encoded}`]);
  });

  it("builds Bitbucket app password auth headers", () => {
    const encoded = Buffer.from("bb-user:bb-secret", "utf8").toString("base64");

    expect(
      buildGitAuthArgs({
        provider: "bitbucket",
        token: "bb-secret",
        username: "bb-user",
      }),
    ).toEqual(["-c", `http.https://bitbucket.org/.extraheader=Authorization: Basic ${encoded}`]);
  });

  it("builds Bitbucket access token auth headers with x-token-auth", () => {
    const encoded = Buffer.from("x-token-auth:bb-token", "utf8").toString("base64");

    expect(
      buildGitAuthArgs({
        provider: "bitbucket",
        token: "bb-token",
      }),
    ).toEqual(["-c", `http.https://bitbucket.org/.extraheader=Authorization: Basic ${encoded}`]);
  });

  it("collects redactable secret values for Bitbucket app passwords", () => {
    const values = gitAuthSecretValues({
      provider: "bitbucket",
      token: "bb-secret",
      username: "bb-user",
    });

    expect(values).toContain("bb-secret");
    expect(values).toContain("bb-user");
  });
});
