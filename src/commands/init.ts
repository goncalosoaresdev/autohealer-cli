import type { Command } from "commander";
import { createInitFiles } from "../init/create-init-files.js";
import { ensureGlobalEnvFile } from "../init/global-env.js";
import { info, success } from "../utils/logger.js";
import { homedir } from "node:os";

type InitOptions = {
  force?: boolean;
};

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(`${home}/`) ? path.replace(home, "~") : path;
}

export function registerInitCommand(program: Command): void {
  program
    .command("init")
    .description("Create starter Autohealer config and environment files.")
    .option("-f, --force", "Overwrite existing generated files.")
    .action(async (options: InitOptions) => {
      const results = [
        ...(await createInitFiles({
          cwd: process.cwd(),
          force: options.force,
        })),
        await ensureGlobalEnvFile({ force: options.force }),
      ];

      for (const result of results) {
        const relativePath = result.path.startsWith(process.cwd())
          ? result.path.replace(`${process.cwd()}/`, "")
          : displayPath(result.path);

        if (result.status === "created") {
          success(`Created ${relativePath}`);
        } else if (result.status === "overwritten") {
          success(`Overwrote ${relativePath}`);
        } else {
          info(`Skipped ${relativePath} because it already exists`);
        }
      }

      info("");
      info("Next steps:");
      info("  1. Edit autohealer.yml for this repository.");
      info("  2. Fill in ~/.autohealer/.env with your tokens.");
      info("  3. Optional: add ./.env here to override tokens for this repo only.");
      info("  4. Run autohealer config validate.");
      info("  5. Run autohealer doctor.");
    });
}
