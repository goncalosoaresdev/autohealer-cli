import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { autohealerConfigTemplate, projectEnvExampleTemplate } from "./templates.js";

export type InitFileResult = {
  path: string;
  status: "created" | "skipped" | "overwritten";
};

export type CreateInitFilesOptions = {
  cwd: string;
  force?: boolean;
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function writeInitialFile(path: string, content: string, force: boolean): Promise<InitFileResult> {
  const fileExists = await exists(path);

  if (fileExists && !force) {
    return { path, status: "skipped" };
  }

  await writeFile(path, content, "utf8");

  return {
    path,
    status: fileExists ? "overwritten" : "created",
  };
}

export async function createInitFiles(options: CreateInitFilesOptions): Promise<InitFileResult[]> {
  const force = options.force ?? false;

  return [
    await writeInitialFile(join(options.cwd, "autohealer.yml"), autohealerConfigTemplate, force),
    await writeInitialFile(join(options.cwd, ".env.example"), projectEnvExampleTemplate, force),
  ];
}
