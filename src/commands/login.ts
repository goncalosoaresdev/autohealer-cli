import type { Command } from "commander";
import { runLoginFlow } from "../auth/login-flow.js";
import { authSkipBlockedMessage, resolveApiBaseUrl, isAuthSkipped } from "../auth/config.js";
import { saveLocalSession } from "../auth/session.js";
import { defaultWorkDir } from "../paths.js";
import { failure, info, success } from "../utils/logger.js";

type LoginOptions = {
  apiUrl?: string;
  workDir?: string;
  noOpen?: boolean;
  local?: boolean;
  cloud?: boolean;
};

export const LOGIN_HELP_EXAMPLES = `
Session modes:
  Cloud (default)  Sign in with your Autohealer account in the browser.
                   Required for cloud features. Enables run and watch with entitlement check.
  Local (--local)  No account and no browser. Stores a local-only session on this machine.
                   Enables run and watch without calling Autohealer cloud APIs.

Examples:
  $ autohealer login                 Cloud sign-in (same as --cloud)
  $ autohealer login --cloud         Cloud sign-in (explicit)
  $ autohealer login --local         Local-only mode (no browser)
  $ autohealer login --no-open       Cloud sign-in; print URL instead of opening browser
  $ autohealer login --help          Show this help
`;

export function registerLoginCommand(program: Command): void {
  program
    .command("login")
    .description(
      "Sign in for this CLI: cloud account (default) or local-only mode without an Autohealer account.",
    )
    .option(
      "--local",
      "Local-only mode: no browser, no cloud account. Run and watch work offline; cloud features need cloud login.",
    )
    .option(
      "--cloud",
      "Cloud account sign-in via browser (default when neither --local nor --cloud is passed).",
    )
    .option("--api-url <url>", "Cloud API base URL (cloud login only; default: AUTOHEALER_API_URL or https://app.autohealer.com).")
    .option("--work-dir <path>", "Autohealer work directory.", defaultWorkDir())
    .option("--no-open", "Cloud login only: print the sign-in URL instead of opening a browser.")
    .addHelpText("after", LOGIN_HELP_EXAMPLES)
    .action(async (options: LoginOptions) => {
      const blockedBypass = authSkipBlockedMessage();
      if (blockedBypass) {
        failure(blockedBypass);
        process.exitCode = 1;
        return;
      }

      if (isAuthSkipped()) {
        info("AUTOHEALER_DEV_MODE=1 and AUTOHEALER_SKIP_AUTH=1 are set; login is not required.");
        return;
      }

      if (options.local && options.cloud) {
        failure('Choose one session mode: "autohealer login --local" or "autohealer login" (cloud).');
        info('Run "autohealer login --help" for details.');
        process.exitCode = 1;
        return;
      }

      if (options.local) {
        if (options.noOpen) {
          info("Note: --no-open applies to cloud browser login only; ignored for --local.");
        }

        if (options.apiUrl) {
          info("Note: --api-url applies to cloud login only; ignored for --local.");
        }

        await saveLocalSession(options.workDir);
        success("Signed in with local-only mode.");
        info("Run and watch are enabled without an Autohealer cloud account.");
        info('Cloud features will require "autohealer login" (cloud).');
        return;
      }

      const apiBaseUrl = resolveApiBaseUrl(options.apiUrl);

      info(`Opening Autohealer cloud login (${apiBaseUrl})...`);
      info("Complete sign-in in your browser, then return here.");

      try {
        const result = await runLoginFlow({
          apiBaseUrl: options.apiUrl,
          workDir: options.workDir,
          openBrowser: !options.noOpen,
          onAuthUrl: options.noOpen ? (authUrl) => info(`Login URL: ${authUrl}`) : undefined,
        });

        success(`Logged in to cloud as ${result.credentials.user.email} (${result.credentials.user.plan} plan).`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failure(message);

        if (options.noOpen) {
          info(`Start cloud login at: ${apiBaseUrl}/cli/auth`);
        }

        process.exitCode = 1;
      }
    });
}
