import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadLayeredEnv, hasShellEnvSecrets } from "../../src/config/load-env.js";

const trackedKeys = ["GITHUB_TOKEN", "SENTRY_TOKEN", "FROM_SHELL"] as const;

describe("loadLayeredEnv", () => {
  afterEach(() => {
    for (const key of trackedKeys) {
      delete process.env[key];
    }
  });

  it("loads global defaults and applies project overrides", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "autohealer-global-env-"));
    const cwd = await mkdtemp(join(tmpdir(), "autohealer-project-env-"));

    await writeFile(
      join(workDir, ".env"),
      "GITHUB_TOKEN=global-token\nSENTRY_TOKEN=global-sentry\n",
      "utf8",
    );
    await writeFile(join(cwd, ".env"), "SENTRY_TOKEN=project-sentry\n", "utf8");

    const result = loadLayeredEnv({ workDir, cwd });

    expect(result.globalExists).toBe(true);
    expect(result.projectExists).toBe(true);
    expect(process.env.GITHUB_TOKEN).toBe("global-token");
    expect(process.env.SENTRY_TOKEN).toBe("project-sentry");
  });

  it("does not override shell exports", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "autohealer-global-env-"));
    const cwd = await mkdtemp(join(tmpdir(), "autohealer-project-env-"));

    process.env.FROM_SHELL = "shell-value";
    await writeFile(join(workDir, ".env"), "FROM_SHELL=global-value\n", "utf8");
    await writeFile(join(cwd, ".env"), "FROM_SHELL=project-value\n", "utf8");

    loadLayeredEnv({ workDir, cwd });

    expect(process.env.FROM_SHELL).toBe("shell-value");
  });
});

describe("hasShellEnvSecrets", () => {
  afterEach(() => {
    delete process.env.GITHUB_TOKEN;
    delete process.env.SENTRY_TOKEN;
  });

  it("returns true when a known secret is exported in the shell", () => {
    process.env.GITHUB_TOKEN = "shell-token";

    expect(hasShellEnvSecrets()).toBe(true);
  });

  it("returns false when no known secrets are exported", () => {
    expect(hasShellEnvSecrets()).toBe(false);
  });
});

describe("ensureGlobalEnvFile permissions", () => {
  it("writes the global env file as chmod 600", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "autohealer-global-env-"));
    const { ensureGlobalEnvFile } = await import("../../src/init/global-env.js");

    await ensureGlobalEnvFile({ workDir });
    const fileStat = await stat(join(workDir, ".env"));

    expect(fileStat.isFile()).toBe(true);
    if (process.platform !== "win32") {
      expect(fileStat.mode & 0o777).toBe(0o600);
    }
  });
});
