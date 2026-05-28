import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { credentialsPath } from "../../src/auth/credentials.js";
import { ensureLocalOrCloudSession } from "../../src/auth/ensure-auth.js";
import { loadSession, saveLocalSession } from "../../src/auth/session.js";

const workDirs: string[] = [];

afterEach(async () => {
  await Promise.all(workDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  workDirs.length = 0;
});

async function createWorkDir(): Promise<string> {
  const dir = join(tmpdir(), `autohealer-session-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await mkdir(dir, { recursive: true });
  workDirs.push(dir);
  return dir;
}

describe("saveLocalSession", () => {
  it("writes a local session file", async () => {
    const workDir = await createWorkDir();

    await saveLocalSession(workDir);

    const raw = await readFile(credentialsPath(workDir), "utf8");
    expect(JSON.parse(raw)).toMatchObject({
      mode: "local",
      created_at: expect.any(String),
    });
  });
});

describe("loadSession", () => {
  it("loads a local session", async () => {
    const workDir = await createWorkDir();
    await saveLocalSession(workDir);

    await expect(loadSession(workDir)).resolves.toMatchObject({
      mode: "local",
    });
  });
});

describe("ensureLocalOrCloudSession", () => {
  it("allows run and watch when a local session exists", async () => {
    const workDir = await createWorkDir();
    await saveLocalSession(workDir);

    await expect(ensureLocalOrCloudSession(workDir)).resolves.toBeUndefined();
  });
});
