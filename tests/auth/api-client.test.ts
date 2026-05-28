import { describe, expect, it, vi } from "vitest";
import {
  exchangeCliToken,
  fetchEntitlements,
  refreshCliToken,
  tokenResponseToCredentials,
} from "../../src/auth/api-client.js";

describe("auth api client", () => {
  it("exchanges authorization codes", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () =>
        JSON.stringify({
          access_token: "ah_access",
          refresh_token: "ahr_refresh",
          token_type: "Bearer",
          expires_in: 3600,
          user: {
            id: "user-1",
            email: "dev@example.com",
            plan: "free",
          },
        }),
    }));

    const token = await exchangeCliToken(
      "https://app.test",
      {
        code: "code-1",
        codeVerifier: "verifier",
        state: "state-1",
      },
      fetchMock as unknown as typeof fetch,
    );

    expect(token.access_token).toBe("ah_access");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://app.test/api/cli/token",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("stores credentials with expiry", () => {
    const credentials = tokenResponseToCredentials("https://app.test", {
      access_token: "ah_access",
      refresh_token: "ahr_refresh",
      token_type: "Bearer",
      expires_in: 60,
      user: {
        id: "user-1",
        email: "dev@example.com",
        plan: "free",
      },
    });

    expect(credentials.api_base_url).toBe("https://app.test");
    expect(Date.parse(credentials.expires_at)).toBeGreaterThan(Date.now());
  });

  it("fetches entitlements with bearer token", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () =>
        JSON.stringify({
          active: true,
          plan: "free",
        }),
    }));

    const entitlements = await fetchEntitlements(
      "https://app.test",
      "ah_access",
      fetchMock as unknown as typeof fetch,
    );

    expect(entitlements.active).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://app.test/api/cli/entitlements",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer ah_access",
        }),
      }),
    );
  });

  it("refreshes tokens", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () =>
        JSON.stringify({
          access_token: "ah_new",
          refresh_token: "ahr_new",
          token_type: "Bearer",
          expires_in: 3600,
          user: {
            id: "user-1",
            email: "dev@example.com",
            plan: "free",
          },
        }),
    }));

    const token = await refreshCliToken("https://app.test", "ahr_old", fetchMock as unknown as typeof fetch);

    expect(token.access_token).toBe("ah_new");
  });
});
