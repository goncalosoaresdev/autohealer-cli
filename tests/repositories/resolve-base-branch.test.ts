import { describe, expect, it, vi } from "vitest";
import { resolveBaseBranch } from "../../src/repositories/resolve-base-branch.js";

describe("resolveBaseBranch", () => {
  it("returns configured branch when set", async () => {
    const branch = await resolveBaseBranch(
      { provider: "github", name: "org/repo", branch: "develop" },
      { token: "token" },
    );

    expect(branch).toBe("develop");
  });

  it("fetches GitHub default branch when branch is omitted", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ default_branch: "trunk" }),
    }));

    const branch = await resolveBaseBranch(
      { provider: "github", name: "org/repo" },
      { token: "token" },
      fetchMock as unknown as typeof fetch,
    );

    expect(branch).toBe("trunk");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("falls back to main when GitHub API fails", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
    }));

    const branch = await resolveBaseBranch(
      { provider: "github", name: "org/repo" },
      { token: "token" },
      fetchMock as unknown as typeof fetch,
    );

    expect(branch).toBe("main");
  });

  it("fetches Bitbucket mainbranch when branch is omitted", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ mainbranch: { name: "master" } }),
    }));

    const branch = await resolveBaseBranch(
      { provider: "bitbucket", name: "team/repo" },
      { token: "token", username: "user" },
      fetchMock as unknown as typeof fetch,
    );

    expect(branch).toBe("master");
  });
});
