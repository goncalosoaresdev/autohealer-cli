import type { Command } from "commander";
import {
  checkForUpdate,
  readInstalledVersion,
  resolveInstalledBundleRoot,
  runUpdate,
} from "../update/index.js";
import { failure, info, success } from "../utils/logger.js";

type UpdateCommandOptions = {
  version?: string;
  check?: boolean;
  force?: boolean;
};

export function registerUpdateCommand(program: Command): void {
  program
    .command("update")
    .description("Download and install the latest Autohealer release.")
    .option("--version <tag>", "Install a specific release tag (e.g. v0.1.0).")
    .option("--check", "Only report whether an update is available.")
    .option("--force", "Reinstall even if the requested version is already active.")
    .action(async (options: UpdateCommandOptions) => {
      try {
        const bundleRoot = resolveInstalledBundleRoot();
        if (!bundleRoot) {
          failure("Autohealer was not installed via the install script.");
          info("Install or update with:");
          info("  curl -fsSL https://cli.getautohealer.com/install.sh | bash");
          process.exitCode = 1;
          return;
        }

        const currentVersion = readInstalledVersion(bundleRoot);

        if (options.check) {
          const result = await checkForUpdate(currentVersion);
          if (result.updateAvailable) {
            info(`Update available: v${currentVersion} -> ${result.latestVersion}`);
            info('Run "autohealer update" to install it.');
            process.exitCode = 1;
            return;
          }

          success(`Autohealer v${currentVersion} is up to date.`);
          return;
        }

        if (!options.version && !options.force) {
          const result = await checkForUpdate(currentVersion);
          if (!result.updateAvailable) {
            success(`Autohealer v${currentVersion} is already up to date.`);
            info('Use "autohealer update --force" to reinstall the current version.');
            return;
          }

          info(`Updating Autohealer v${currentVersion} -> ${result.latestVersion}...`);
        } else {
          info(`Installing Autohealer ${options.version ?? "release"}...`);
        }

        const result = await runUpdate({
          requestedVersion: options.version,
          force: options.force,
        });

        if (!result.updated) {
          success(`Autohealer v${result.currentVersion} is already up to date.`);
          return;
        }

        success(`Updated Autohealer to ${result.targetVersion}.`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failure(message);
        process.exitCode = 1;
      }
    });
}
