import { describe, expect, it } from "vitest";
import { cliAuthUrl, resolveApiBaseUrl } from "../../src/auth/config.js";

describe("auth config", () => {
  it("builds cli auth URLs with PKCE params", () => {
    const url = cliAuthUrl("https://app.test/", {
      state: "state-1",
      codeChallenge: "challenge-1",
      port: 54321,
    });

    expect(url).toBe(
      "https://app.test/cli/auth?state=state-1&code_challenge=challenge-1&code_challenge_method=S256&port=54321",
    );
  });

  it("strips trailing slashes from API base URLs", () => {
    expect(resolveApiBaseUrl("https://app.test/")).toBe("https://app.test");
  });

  it("allows localhost HTTP for development", () => {
    expect(resolveApiBaseUrl("http://localhost:3000/")).toBe("http://localhost:3000");
  });

  it("rejects non-local HTTP API URLs", () => {
    expect(() => resolveApiBaseUrl("http://example.test")).toThrow("must use HTTPS");
  });
});
