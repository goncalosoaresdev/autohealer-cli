import type { Command } from "commander";
import { clearSession } from "../auth/session.js";
import { defaultWorkDir } from "../paths.js";
import { success } from "../utils/logger.js";

type LogoutOptions = {
  workDir?: string;
};

export function registerLogoutCommand(program: Command): void {
  program
    .command("logout")
    .description("Remove the stored Autohealer session (local or cloud) from this machine.")
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .action(async (options: LogoutOptions) => {
      await clearSession(options.workDir);
      success("Logged out.");
    });
}
