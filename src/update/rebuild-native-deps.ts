import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import { commandExistsSync } from "../utils/command.js";

function nativeModuleBuildHint(): string {
  if (process.platform === "darwin") {
    return "On macOS, install Xcode Command Line Tools (xcode-select --install).";
  }

  if (process.platform === "linux") {
    return "On Linux, install build tools (e.g. Debian/Ubuntu: build-essential python3, Alpine: build-base python3).";
  }

  return "Install your platform C++ build tools and Python, then retry.";
}

export const NATIVE_MODULES_ABI_MARKER = ".native-modules-abi";
const BETTER_SQLITE3_RELATIVE = "node_modules/better-sqlite3";

export function currentNodeModuleAbi(): string {
  return process.versions.modules;
}

export async function readStoredNativeModuleAbi(bundleRoot: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(path.join(bundleRoot, NATIVE_MODULES_ABI_MARKER), "utf8");
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

async function betterSqlitePresent(bundleRoot: string): Promise<boolean> {
  try {
    await fs.access(path.join(bundleRoot, BETTER_SQLITE3_RELATIVE));
    return true;
  } catch {
    return false;
  }
}

export function canLoadBetterSqlite(bundleRoot: string): boolean {
  try {
    const requireFromBundle = createRequire(path.join(bundleRoot, "package.json"));
    const Database = requireFromBundle("better-sqlite3") as typeof import("better-sqlite3");
    const db = new Database(":memory:");
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function needsNativeModuleRebuild(bundleRoot: string): Promise<boolean> {
  if (!(await betterSqlitePresent(bundleRoot))) {
    return false;
  }

  return !canLoadBetterSqlite(bundleRoot);
}

async function writeNativeModuleAbiMarker(bundleRoot: string): Promise<void> {
  await fs.writeFile(
    path.join(bundleRoot, NATIVE_MODULES_ABI_MARKER),
    `${currentNodeModuleAbi()}\n`,
    "utf8",
  );
}

export async function rebuildNativeModules(
  bundleRoot: string,
  options: { ifNeeded?: boolean; quiet?: boolean } = {},
): Promise<void> {
  if (options.ifNeeded && !(await needsNativeModuleRebuild(bundleRoot))) {
    return;
  }

  if (!(await betterSqlitePresent(bundleRoot))) {
    return;
  }

  const scriptPath = path.join(bundleRoot, "bin", "rebuild-native-deps.sh");
  let hasRebuildScript = false;

  try {
    await fs.stat(scriptPath);
    hasRebuildScript = true;
  } catch {
    hasRebuildScript = false;
  }

  if (hasRebuildScript) {
    const args = [scriptPath, bundleRoot];
    if (options.ifNeeded) {
      args.push("--if-needed");
    }

    const result = spawnSync("sh", args, {
      encoding: "utf8",
      stdio: options.quiet ? "pipe" : "inherit",
    });

    if (result.status !== 0) {
      throw new Error(
        result.stderr?.trim() ||
          `Failed to rebuild native modules for your Node.js version. ${nativeModuleBuildHint()}`,
      );
    }

    return;
  }

  if (options.ifNeeded && canLoadBetterSqlite(bundleRoot)) {
    await writeNativeModuleAbiMarker(bundleRoot);
    return;
  }

  if (!commandExistsSync("npm")) {
    if (canLoadBetterSqlite(bundleRoot)) {
      await writeNativeModuleAbiMarker(bundleRoot);
      return;
    }

    throw new Error(
      `npm is required to compile native modules for Node ${process.version}. Install Node from https://nodejs.org/, then run:\n  cd "${bundleRoot}" && npm rebuild better-sqlite3`,
    );
  }

  const result = spawnSync("npm", ["rebuild", "better-sqlite3", "--silent"], {
    cwd: bundleRoot,
    encoding: "utf8",
    stdio: options.quiet ? "pipe" : "inherit",
  });

  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() ||
        `Failed to rebuild better-sqlite3 for your Node.js version. ${nativeModuleBuildHint()}`,
    );
  }

  if (!canLoadBetterSqlite(bundleRoot)) {
    throw new Error(
      `Native module rebuild finished but better-sqlite3 still cannot load. ${nativeModuleBuildHint()}`,
    );
  }

  await writeNativeModuleAbiMarker(bundleRoot);
}
