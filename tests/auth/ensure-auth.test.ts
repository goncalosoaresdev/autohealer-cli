import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveCredentials } from "../../src/auth/credentials.js";
import {
  ensureAuthenticated,
  ensureEntitled,
  NotAuthenticatedError,
  NotEntitledError,
} from "../../src/auth/ensure-auth.js";

const workDirs: string[] = [];

afterEach(async () => {
  delete process.env.AUTOHEALER_SKIP_AUTH;
  delete process.env.AUTOHEALER_DEV_MODE;

  await Promise.all(workDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  workDirs.length = 0;
});

async function createWorkDir(): Promise<string> {
  const dir = join(tmpdir(), `autohealer-auth-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await mkdir(dir, { recursive: true });
  workDirs.push(dir);
  return dir;
}

describe("ensureAuthenticated", () => {
  it("skips only when development mode also allows AUTOHEALER_SKIP_AUTH=1", async () => {
    process.env.AUTOHEALER_SKIP_AUTH = "1";
    process.env.AUTOHEALER_DEV_MODE = "1";

    await expect(ensureAuthenticated(await createWorkDir())).resolves.toBeUndefined();
  });

  it("rejects AUTOHEALER_SKIP_AUTH without explicit development mode", async () => {
    process.env.AUTOHEALER_SKIP_AUTH = "1";

    await expect(ensureAuthenticated(await createWorkDir())).rejects.toThrow(
      "AUTOHEALER_SKIP_AUTH requires AUTOHEALER_DEV_MODE=1",
    );
  });

  it("throws when credentials are missing", async () => {
    await expect(ensureAuthenticated(await createWorkDir())).rejects.toBeInstanceOf(NotAuthenticatedError);
  });

  it("refreshes expired credentials", async () => {
    const workDir = await createWorkDir();

    await saveCredentials(
      {
        access_token: "old",
        refresh_token: "refresh",
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        api_base_url: "https://app.test",
        user: {
          id: "user-1",
          email: "dev@example.com",
          plan: "free",
        },
      },
      workDir,
    );

    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/api/cli/refresh")) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              access_token: "new",
              refresh_token: "refresh-new",
              token_type: "Bearer",
              expires_in: 3600,
              user: {
                id: "user-1",
                email: "dev@example.com",
                plan: "free",
              },
            }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const credentials = await ensureAuthenticated(workDir);
      expect(credentials?.access_token).toBe("new");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("ensureEntitled", () => {
  it("refreshes credentials and retries when entitlements reject an expired access token", async () => {
    const workDir = await createWorkDir();
    const credentials = {
      access_token: "old-access",
      refresh_token: "refresh",
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      api_base_url: "https://app.test",
      user: {
        id: "user-1",
        email: "dev@example.com",
        plan: "free",
      },
    };

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/cli/entitlements")) {
        const authorization = init?.headers as Record<string, string> | undefined;

        if (authorization?.Authorization === "Bearer old-access") {
          return {
            ok: false,
            status: 401,
            text: async () => JSON.stringify({ error: "expired" }),
          };
        }

        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              active: true,
              plan: "pro",
            }),
        };
      }

      if (url.endsWith("/api/cli/refresh")) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              access_token: "new-access",
              refresh_token: "refresh-new",
              token_type: "Bearer",
              expires_in: 3600,
              user: credentials.user,
            }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await expect(ensureEntitled(credentials, workDir)).resolves.toEqual({
        active: true,
        plan: "pro",
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("throws when subscription is inactive", async () => {
    const credentials = {
      access_token: "token",
      refresh_token: "refresh",
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      api_base_url: "https://app.test",
      user: {
        id: "user-1",
        email: "dev@example.com",
        plan: "free",
      },
    };

    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 403,
      text: async () =>
        JSON.stringify({
          active: false,
          reason: "subscription_canceled",
        }),
    }));

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await expect(ensureEntitled(credentials)).rejects.toBeInstanceOf(NotEntitledError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
