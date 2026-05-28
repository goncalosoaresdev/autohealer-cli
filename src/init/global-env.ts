import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { globalEnvPath } from "../config/env-paths.js";
import { globalEnvTemplate } from "./templates.js";
import type { InitFileResult } from "./create-init-files.js";

export type EnsureGlobalEnvOptions = {
  force?: boolean;
  workDir?: string;
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function ensureGlobalEnvFile(options: EnsureGlobalEnvOptions = {}): Promise<InitFileResult> {
  const path = globalEnvPath(options.workDir);
  const fileExists = await exists(path);

  if (fileExists && !options.force) {
    return { path, status: "skipped" };
  }

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, globalEnvTemplate, "utf8");
  await chmod(path, 0o600);

  return {
    path,
    status: fileExists ? "overwritten" : "created",
  };
}
