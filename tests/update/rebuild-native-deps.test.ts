import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NATIVE_MODULES_ABI_MARKER,
  canLoadBetterSqlite,
  currentNodeModuleAbi,
  needsNativeModuleRebuild,
  readStoredNativeModuleAbi,
} from "../../src/update/rebuild-native-deps.js";

describe("rebuild-native-deps", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports no rebuild when better-sqlite3 is absent", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-native-"));
    await expect(needsNativeModuleRebuild(dir)).resolves.toBe(false);
  });

  it("reports rebuild when better-sqlite3 cannot open a database", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-native-"));
    const sqliteDir = join(dir, "node_modules", "better-sqlite3");
    await mkdir(sqliteDir, { recursive: true });
    await writeFile(join(sqliteDir, "package.json"), "{}");
    await writeFile(join(dir, NATIVE_MODULES_ABI_MARKER), `${currentNodeModuleAbi()}\n`);

    await expect(needsNativeModuleRebuild(dir)).resolves.toBe(true);
  });

  it("reads stored ABI marker", async () => {
    const dir = await mkdtemp(join(tmpdir(), "autohealer-native-"));
    await writeFile(join(dir, NATIVE_MODULES_ABI_MARKER), `${currentNodeModuleAbi()}\n`);

    await expect(readStoredNativeModuleAbi(dir)).resolves.toBe(currentNodeModuleAbi());
  });

  it("detects load failures for mismatched native modules", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(canLoadBetterSqlite("/definitely/missing/bundle")).toBe(false);
  });
});
