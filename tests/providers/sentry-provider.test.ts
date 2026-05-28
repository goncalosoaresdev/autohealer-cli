import { describe, expect, it, vi } from "vitest";
import { SentryProvider } from "../../src/providers/sentry/sentry-provider.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
    },
  });
}

describe("SentryProvider", () => {
  it("normalizes Sentry issue details and latest stacktrace", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/events/latest/")) {
        return jsonResponse(200, {
          entries: [
            {
              type: "exception",
              data: {
                values: [
                  {
                    stacktrace: {
                      frames: [
                        {
                          filename: "src/users.ts",
                          function: "showUser",
                          lineno: 42,
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse(200, {
        id: "123",
        shortId: "BACKEND-1",
        title: "TypeError: Cannot read properties of undefined",
        permalink: "https://sentry.example/issues/123",
        level: "error",
        culprit: "users.show",
        status: "unresolved",
        project: {
          slug: "backend-api",
        },
        metadata: {
          type: "TypeError",
        },
      });
    });

    const provider = new SentryProvider({
      token: "sentry-secret",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    const issue = await provider.fetchIssue("123");

    expect(issue).toEqual({
      id: "123",
      provider: "sentry",
      title: "TypeError: Cannot read properties of undefined",
      url: "https://sentry.example/issues/123",
      level: "error",
      culprit: "users.show",
      status: "unresolved",
      project: "backend-api",
      stacktrace: "src/users.ts:42 in showUser",
      metadata: {
        type: "TypeError",
        shortId: "BACKEND-1",
        org: "my-org",
        project: "backend-api",
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sentry.io/api/0/organizations/my-org/issues/123/",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer sentry-secret",
        }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sentry.io/api/0/organizations/my-org/issues/123/events/latest/",
      expect.any(Object),
    );
    expect(JSON.stringify(issue)).not.toContain("sentry-secret");
  });

  it("still returns issue details when latest event stacktrace is unavailable", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/events/latest/")) {
        return jsonResponse(404, { detail: "not found" });
      }

      return jsonResponse(200, {
        id: "123",
        title: "Backend error",
      });
    });

    const provider = new SentryProvider({
      token: "sentry-secret",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    const issue = await provider.fetchIssue("123");

    expect(issue.title).toBe("Backend error");
    expect(issue.stacktrace).toBeUndefined();
  });

  it("throws actionable sanitized errors for missing issue requests", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(404, { detail: "not found" }));
    const provider = new SentryProvider({
      token: "sentry-secret",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    let error: unknown;

    try {
      await provider.fetchIssue("BACKEND-123");
    } catch (caughtError) {
      error = caughtError;
    }

    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : "";
    expect(message).toContain("Sentry issue was not found or is inaccessible.");
    expect(message).toContain("Use the numeric issue id");
    expect(message).not.toContain("sentry-secret");
  });

  it("lists unresolved issue summaries from the project issues API", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/issues/?")) {
        return jsonResponse(200, [
          {
            id: "120189445",
            title: "Backup failed",
            permalink: "https://sentry.example/issues/120189445",
          },
          {
            id: "999",
            title: "Other error",
          },
        ]);
      }

      return jsonResponse(404, { detail: "not found" });
    });

    const provider = new SentryProvider({
      token: "sentry-secret",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    const issues = await provider.listUnresolvedIssues({
      query: "is:unresolved",
      limit: 2,
    });

    expect(issues).toEqual([
      {
        id: "120189445",
        title: "Backup failed",
        url: "https://sentry.example/issues/120189445",
      },
      {
        id: "999",
        title: "Other error",
        url: undefined,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sentry.io/api/0/projects/my-org/backend-api/issues/?query=is%3Aunresolved&limit=2",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer sentry-secret",
        }),
      }),
    );
  });

  it("throws sanitized errors for rejected tokens", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(401, { detail: "invalid token" }));
    const provider = new SentryProvider({
      token: "sentry-secret",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    let error: unknown;

    try {
      await provider.fetchIssue("123");
    } catch (caughtError) {
      error = caughtError;
    }

    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : "";
    expect(message).toContain("Sentry token was rejected.");
    expect(message).not.toContain("sentry-secret");
  });
});
