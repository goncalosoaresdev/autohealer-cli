import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkForUpdate } from "./update.js";
import { isUpdateCheckSkipped } from "./config.js";
import { readInstalledVersion, resolveInstalledBundleRoot } from "./install-root.js";
import { info } from "../utils/logger.js";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const CLI_SUBCOMMANDS = new Set([
  "config",
  "doctor",
  "init",
  "run",
  "watch",
  "clean",
  "login",
  "logout",
  "update",
]);

type UpdateCheckCache = {
  checkedAt: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
};

function cachePath(): string {
  return path.join(os.homedir(), ".autohealer", "update-check.json");
}

export function resolveCliSubcommand(argv: string[]): string | undefined {
  for (const arg of argv.slice(2)) {
    if (arg === "--") {
      break;
    }

    if (arg.startsWith("-")) {
      continue;
    }

    if (CLI_SUBCOMMANDS.has(arg)) {
      return arg;
    }
  }

  return undefined;
}

export function shouldRunUpdateHintOnInit(argv: string[]): boolean {
  if (isUpdateCheckSkipped()) {
    return false;
  }

  return resolveCliSubcommand(argv) !== "update";
}

async function readCache(currentVersion: string): Promise<UpdateCheckCache | null> {
  try {
    const raw = await fs.readFile(cachePath(), "utf8");
    const parsed = JSON.parse(raw) as UpdateCheckCache;
    const ageMs = Date.now() - Date.parse(parsed.checkedAt);

    if (Number.isNaN(ageMs) || ageMs > CACHE_TTL_MS || parsed.currentVersion !== currentVersion) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

async function writeCache(entry: UpdateCheckCache): Promise<void> {
  await fs.mkdir(path.dirname(cachePath()), { recursive: true });
  await fs.writeFile(cachePath(), JSON.stringify(entry, null, 2));
}

export async function maybePrintUpdateHint(): Promise<void> {
  if (isUpdateCheckSkipped()) {
    return;
  }

  const bundleRoot = resolveInstalledBundleRoot();
  if (!bundleRoot) {
    return;
  }

  try {
    const currentVersion = readInstalledVersion(bundleRoot);
    const cached = await readCache(currentVersion);
    const result = cached ?? await checkForUpdate(currentVersion);

    if (!cached) {
      await writeCache({
        checkedAt: new Date().toISOString(),
        currentVersion: result.currentVersion,
        latestVersion: result.latestVersion,
        updateAvailable: result.updateAvailable,
      });
    }

    if (result.updateAvailable) {
      info(`Update available: v${currentVersion} -> ${result.latestVersion}. Run "autohealer update".`);
    }
  } catch {
    // Best-effort only; ignore network or CDN errors during hint checks.
  }
}
