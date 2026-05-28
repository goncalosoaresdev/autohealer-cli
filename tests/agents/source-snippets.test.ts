import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { collectSnippetRequests, loadSourceSnippets } from "../../src/agents/source-snippets.js";

const issue = {
  id: "123",
  provider: "sentry" as const,
  title: "TypeError in users.show",
  stacktrace: ["app/Http/Controllers/UserController.php:42 in show", "vendor/foo.php:10 in run"].join("\n"),
  metadata: {},
};

describe("collectSnippetRequests", () => {
  it("prefers stacktrace line numbers and deduplicates paths", () => {
    const requests = collectSnippetRequests(issue, ["app/Http/Controllers/UserController.php", "routes/web.php"]);

    expect(requests).toEqual([
      {
        relativePath: "app/Http/Controllers/UserController.php",
        line: 42,
      },
      {
        relativePath: "routes/web.php",
      },
    ]);
  });
});

describe("loadSourceSnippets", () => {
  it("loads numbered excerpts around the stack frame line", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-snippets-"));
    const filePath = join(workspacePath, "app/Http/Controllers/UserController.php");
    await mkdir(join(workspacePath, "app/Http/Controllers"), { recursive: true });
    await writeFile(
      filePath,
      Array.from({ length: 50 }, (_, index) => `line ${index + 1}`).join("\n"),
      "utf8",
    );

    const snippets = await loadSourceSnippets(workspacePath, [
      {
        relativePath: "app/Http/Controllers/UserController.php",
        line: 42,
      },
    ]);

    expect(snippets).toContain("### app/Http/Controllers/UserController.php (around line 42)");
    expect(snippets).toContain("12: line 12");
    expect(snippets).toContain("42: line 42");
    expect(snippets).toContain("50: line 50");
    expect(snippets).not.toContain("vendor/foo.php");
  });

  it("rejects paths outside the workspace", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-snippets-"));
    const snippets = await loadSourceSnippets(workspacePath, [
      {
        relativePath: "../outside.php",
        line: 1,
      },
    ]);

    expect(snippets).toContain("No source snippets could be loaded");
  });

  it("rejects symlinks that resolve outside the workspace", async () => {
    const workspacePath = await mkdtemp(join(tmpdir(), "autohealer-snippets-"));
    const outsidePath = join(await mkdtemp(join(tmpdir(), "autohealer-outside-")), "secret.php");
    await writeFile(outsidePath, "token = secret", "utf8");
    await symlink(outsidePath, join(workspacePath, "linked.php"));

    const snippets = await loadSourceSnippets(workspacePath, [
      {
        relativePath: "linked.php",
        line: 1,
      },
    ]);

    expect(snippets).toContain("No source snippets could be loaded");
    expect(snippets).not.toContain("secret");
  });
});
