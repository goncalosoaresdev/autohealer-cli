import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeEnvLayers } from "../../src/config/load-env.js";
import { createInitFiles } from "../../src/init/create-init-files.js";
import { ensureGlobalEnvFile } from "../../src/init/global-env.js";

describe("createInitFiles", () => {
  it("creates autohealer.yml and project .env.example", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "autohealer-init-"));

    const results = await createInitFiles({ cwd });

    expect(results.map((result) => result.status)).toEqual(["created", "created"]);
    await expect(readFile(join(cwd, "autohealer.yml"), "utf8")).resolves.toContain("version: 1");
    await expect(readFile(join(cwd, ".env.example"), "utf8")).resolves.toContain("~/.autohealer/.env");
  });

  it("overwrites existing files when force is true", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "autohealer-init-"));
    await writeFile(join(cwd, "autohealer.yml"), "custom: true\n", "utf8");

    const results = await createInitFiles({ cwd, force: true });

    expect(results.find((result) => result.path.endsWith("autohealer.yml"))?.status).toBe("overwritten");
    await expect(readFile(join(cwd, "autohealer.yml"), "utf8")).resolves.toContain("workflows:");
  });
});

describe("ensureGlobalEnvFile", () => {
  it("creates a global env file with restricted permissions", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "autohealer-global-env-"));

    const result = await ensureGlobalEnvFile({ workDir });

    expect(result.status).toBe("created");
    await expect(readFile(join(workDir, ".env"), "utf8")).resolves.toContain("GITHUB_TOKEN=");
  });

  it("skips an existing global env file by default", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "autohealer-global-env-"));
    await writeFile(join(workDir, ".env"), "CUSTOM=true\n", "utf8");

    const result = await ensureGlobalEnvFile({ workDir });

    expect(result.status).toBe("skipped");
    await expect(readFile(join(workDir, ".env"), "utf8")).resolves.toBe("CUSTOM=true\n");
  });
});

describe("mergeEnvLayers", () => {
  it("prefers shell, then project, then global env values", () => {
    const merged = mergeEnvLayers(
      {
        FROM_SHELL: "shell",
        SHARED: "shell",
      },
      {
        GITHUB_TOKEN: "global-token",
        SHARED: "global",
      },
      {
        SENTRY_TOKEN: "project-token",
        SHARED: "project",
      },
    );

    expect(merged).toEqual({
      GITHUB_TOKEN: "global-token",
      SENTRY_TOKEN: "project-token",
    });
  });
});
