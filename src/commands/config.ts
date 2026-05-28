import type { Command } from "commander";
import { validateConfig } from "../config/validate-config.js";
import { ensureGlobalEnvFile } from "../init/global-env.js";
import { failure, info, success } from "../utils/logger.js";
import { homedir } from "node:os";

type ConfigValidateOptions = {
  config: string;
};

type ConfigEnvInitOptions = {
  force?: boolean;
};

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(`${home}/`) ? path.replace(home, "~") : path;
}

export function registerConfigCommand(program: Command): void {
  const config = program.command("config").description("Work with autohealer configuration.");

  config
    .command("validate")
    .description("Validate an autohealer YAML config file.")
    .option("-c, --config <path>", "Path to config file.", "autohealer.yml")
    .action(async (options: ConfigValidateOptions) => {
      const result = await validateConfig(options.config);

      if (result.ok) {
        success(`Config is valid: ${options.config}`);
        return;
      }

      failure(`Config is invalid: ${options.config}`);
      for (const error of result.errors) {
        console.error(`  - ${error}`);
      }
      process.exitCode = 1;
    });

  const env = config.command("env").description("Manage Autohealer environment files.");

  env
    .command("init")
    .description("Create or refresh the global ~/.autohealer/.env secrets file.")
    .option("-f, --force", "Overwrite an existing global .env file.")
    .action(async (options: ConfigEnvInitOptions) => {
      const result = await ensureGlobalEnvFile({ force: options.force });
      const label = displayPath(result.path);

      if (result.status === "created") {
        success(`Created ${label}`);
      } else if (result.status === "overwritten") {
        success(`Overwrote ${label}`);
      } else {
        info(`Skipped ${label} because it already exists`);
      }

      info("Fill in your provider tokens, then run autohealer doctor.");
    });
}
