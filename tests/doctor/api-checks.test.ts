import { describe, expect, it, vi } from "vitest";
import {
  checkBitbucketRepo,
  checkGithubIssues,
  checkGithubRepo,
  checkJiraProject,
  checkSentryProject,
} from "../../src/doctor/api-checks.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
    },
  });
}

describe("checkGithubRepo", () => {
  it("checks GitHub repository access without exposing the token", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { default_branch: "main" }));

    const result = await checkGithubRepo({
      token: "secret-token",
      repo: "my-org/backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result).toEqual({
      ok: true,
      message: "GitHub repo accessible: my-org/backend-api (default branch: main)",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/repos/my-org/backend-api",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer secret-token",
        }),
      }),
    );
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });

  it("returns a sanitized failure for inaccessible GitHub repositories", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(404, { message: "Not Found" }));

    const result = await checkGithubRepo({
      token: "secret-token",
      repo: "my-org/backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe("GitHub repo inaccessible: my-org/backend-api");
    expect(result.detail).toContain("Resource was not found");
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });
});

describe("checkBitbucketRepo", () => {
  it("checks Bitbucket repository access with app password auth", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { mainbranch: { name: "main" } }));

    const result = await checkBitbucketRepo({
      token: "secret-token",
      username: "bb-user",
      repo: "acme/api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result).toEqual({
      ok: true,
      message: "Bitbucket repo accessible: acme/api (default branch: main)",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.bitbucket.org/2.0/repositories/acme/api",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Basic /),
        }),
      }),
    );
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });
});

describe("checkGithubIssues", () => {
  it("checks repository and issue search access without exposing the token", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/repos/my-org/backend-api")) {
        return jsonResponse(200, { full_name: "my-org/backend-api" });
      }

      if (url.includes("/search/issues")) {
        return jsonResponse(200, { items: [] });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await checkGithubIssues({
      repoName: "my-org/backend-api",
      runLabel: "autohealer",
      token: "secret-token",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result).toEqual({
      ok: true,
      message: "GitHub issues accessible: my-org/backend-api (label: autohealer)",
    });
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });
});

describe("checkJiraProject", () => {
  it("checks Jira project and JQL access without exposing credentials", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/project/BACKEND")) {
        return jsonResponse(200, { key: "BACKEND" });
      }

      if (url.includes("/search/jql")) {
        return jsonResponse(200, { issues: [] });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await checkJiraProject({
      site: "mycompany",
      project: "BACKEND",
      email: "user@example.com",
      token: "secret-token",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result).toEqual({
      ok: true,
      message: "Jira project accessible: mycompany/BACKEND",
    });
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });
});

describe("checkSentryProject", () => {
  it("checks Sentry project access without exposing the token", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { slug: "backend-api" }));

    const result = await checkSentryProject({
      token: "secret-token",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result).toEqual({
      ok: true,
      message: "Sentry project accessible: my-org/backend-api",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sentry.io/api/0/projects/my-org/backend-api/",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer secret-token",
        }),
      }),
    );
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });

  it("returns a sanitized failure for inaccessible Sentry projects", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(401, { detail: "Invalid token" }));

    const result = await checkSentryProject({
      token: "secret-token",
      org: "my-org",
      project: "backend-api",
      fetch: fetchMock as unknown as typeof globalThis.fetch,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe("Sentry project inaccessible: my-org/backend-api");
    expect(result.detail).toBe("Token was rejected.");
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });
});
