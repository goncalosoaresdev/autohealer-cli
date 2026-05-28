import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPkcePair } from "../../src/auth/pkce.js";

describe("createPkcePair", () => {
  it("creates a valid S256 challenge", () => {
    const pair = createPkcePair();
    const expected = createHash("sha256").update(pair.codeVerifier).digest("base64url");

    expect(pair.state.length).toBeGreaterThan(20);
    expect(pair.codeVerifier.length).toBeGreaterThan(40);
    expect(pair.codeChallenge).toBe(expected);
  });
});
