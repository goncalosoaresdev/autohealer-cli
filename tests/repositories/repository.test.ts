import { describe, expect, it } from "vitest";
import {
  parseGithubRepository,
  parseRepository,
  repositoryCacheName,
  repositoryCloneUrl,
} from "../../src/repositories/repository.js";

describe("repository helpers", () => {
  it("parses GitHub owner/repo names", () => {
    const repo = parseGithubRepository("my-org/backend-api");

    expect(repo).toEqual({
      provider: "github",
      owner: "my-org",
      name: "backend-api",
      fullName: "my-org/backend-api",
    });
  });

  it("builds stable cache names and clone URLs for GitHub", () => {
    const repo = parseGithubRepository("my-org/backend-api");

    expect(repositoryCacheName(repo)).toBe("my-org__backend-api.git");
    expect(repositoryCloneUrl(repo)).toBe("https://github.com/my-org/backend-api.git");
  });

  it("builds Bitbucket clone URLs", () => {
    const repo = parseRepository("bitbucket", "acme-corp/backend-api");

    expect(repo.provider).toBe("bitbucket");
    expect(repositoryCloneUrl(repo)).toBe("https://bitbucket.org/acme-corp/backend-api.git");
  });
});
