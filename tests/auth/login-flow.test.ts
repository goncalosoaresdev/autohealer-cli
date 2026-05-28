import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  waitForCallback: vi.fn(),
  startCliCallbackServer: vi.fn(),
  createPkcePair: vi.fn(),
  exchangeCliToken: vi.fn(),
  saveCredentials: vi.fn(),
  openBrowser: vi.fn(),
}));

vi.mock("../../src/auth/callback-server.js", () => ({
  startCliCallbackServer: mocks.startCliCallbackServer,
}));

vi.mock("../../src/auth/pkce.js", () => ({
  createPkcePair: mocks.createPkcePair,
}));

vi.mock("../../src/auth/api-client.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/auth/api-client.js")>();

  return {
    ...actual,
    exchangeCliToken: mocks.exchangeCliToken,
  };
});

vi.mock("../../src/auth/credentials.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/auth/credentials.js")>();

  return {
    ...actual,
    saveCredentials: mocks.saveCredentials,
  };
});

vi.mock("../../src/auth/open-browser.js", () => ({
  openBrowser: mocks.openBrowser,
}));

import { runLoginFlow } from "../../src/auth/login-flow.js";

describe("runLoginFlow", () => {
  it("emits the auth URL before waiting for the browser callback", async () => {
    const order: string[] = [];

    mocks.createPkcePair.mockReturnValue({
      state: "state-1",
      codeVerifier: "verifier-1",
      codeChallenge: "challenge-1",
    });
    mocks.startCliCallbackServer.mockResolvedValue({
      port: 54321,
      waitForCallback: mocks.waitForCallback.mockImplementation(async () => {
        order.push("wait");
        return {
          code: "code-1",
          state: "state-1",
        };
      }),
      close: vi.fn(),
    });
    mocks.exchangeCliToken.mockResolvedValue({
      access_token: "ah_access",
      refresh_token: "ahr_refresh",
      token_type: "Bearer",
      expires_in: 3600,
      user: {
        id: "user-1",
        email: "dev@example.com",
        plan: "free",
      },
    });

    await runLoginFlow({
      apiBaseUrl: "https://app.test",
      openBrowser: false,
      onAuthUrl: (authUrl) => {
        order.push("url");
        expect(authUrl).toBe(
          "https://app.test/cli/auth?state=state-1&code_challenge=challenge-1&code_challenge_method=S256&port=54321",
        );
      },
    });

    expect(order).toEqual(["url", "wait"]);
    expect(mocks.openBrowser).not.toHaveBeenCalled();
  });
});
