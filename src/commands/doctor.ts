import type { Command } from "commander";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { loadConfig } from "../config/load-config.js";
import { globalEnvPath, projectEnvPath } from "../config/env-paths.js";
import { hasShellEnvSecrets } from "../config/load-env.js";
import { normalizeWorkflow } from "../config/resolve-workflow.js";
import type { AgentConfig } from "../config/schema.js";
import { AGENT_EXECUTABLE_BY_TYPE, resolveAgentExecutable } from "../agents/agent-commands.js";
import { checkIssueProvider } from "../providers/index.js";
import { checkRepoProvider, getRepoProviderDefinition } from "../repositories/index.js";
import { authSkipBlockedMessage, getAuthStatus, isAuthSkipped } from "../auth/index.js";
import { rebuildNativeModules } from "../update/rebuild-native-deps.js";
import { resolveInstalledBundleRoot } from "../update/install-root.js";
import { commandExists } from "../utils/command.js";
import { failure, info, success } from "../utils/logger.js";

type DoctorOptions = {
  config: string;
};

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(`${home}/`) ? path.replace(home, "~") : path;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export function registerDoctorCommand(program: Command): void {
  program
    .command("doctor")
    .description("Check local Autohealer prerequisites.")
    .option("-c, --config <path>", "Path to config file.", "autohealer.yml")
    .action(async (options: DoctorOptions) => {
      info("Checking Autohealer setup...");
      info("");

      let hasFailure = false;

      const blockedBypass = authSkipBlockedMessage();
      if (blockedBypass) {
        failure(blockedBypass);
        hasFailure = true;
      } else if (isAuthSkipped()) {
        info("AUTOHEALER_DEV_MODE=1 and AUTOHEALER_SKIP_AUTH=1 — login check skipped (development).");
      } else {
        const authStatus = await getAuthStatus();

        if (!authStatus.loggedIn) {
          failure("Not signed in.");
          info('  Run "autohealer login --local" for local-only mode, or "autohealer login" for cloud.');
          info('  Run "autohealer login --help" for details.');
          hasFailure = true;
        } else if (authStatus.sessionMode === "local") {
          success("Signed in with local-only mode (run and watch enabled; cloud features need cloud login).");
        } else if (!authStatus.entitled) {
          failure(`Logged in as ${authStatus.email}, but CLI access is inactive.`);
          info(`  Sign in again at ${authStatus.apiBaseUrl}/sign-in`);
          hasFailure = true;
        } else {
          success(`Logged in as ${authStatus.email} (${authStatus.plan} plan).`);
        }
      }

      if (await commandExists("git")) {
        success("git installed");
      } else {
        failure("git not found");
        hasFailure = true;
      }

      const installedBundleRoot = resolveInstalledBundleRoot();
      if (installedBundleRoot) {
        try {
          await rebuildNativeModules(installedBundleRoot, { ifNeeded: true, quiet: true });
          success(`native modules compatible with Node ${process.version}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          failure("native modules are not compatible with your Node.js version");
          for (const line of message.split("\n")) {
            info(`  ${line}`);
          }
          hasFailure = true;
        }
      }

      const globalEnv = globalEnvPath();
      const projectEnv = projectEnvPath(process.cwd());
      const hasGlobalEnv = await fileExists(globalEnv);
      const hasProjectEnv = await fileExists(projectEnv);

      if (hasGlobalEnv) {
        success(`global env file: ${displayPath(globalEnv)}`);
      } else if (hasProjectEnv) {
        info(`global env file missing; using project overrides at ${projectEnv}`);
        success(`project env file: ${projectEnv}`);
      } else if (hasShellEnvSecrets()) {
        success("secrets configured in shell environment (no .env file)");
        info("  Optional: run autohealer config env init to persist secrets in ~/.autohealer/.env");
      } else {
        failure("env file missing");
        info('  Run "autohealer config env init" to create ~/.autohealer/.env');
        info("  Or add a project .env in the current directory.");
        info("  Or export tokens in your shell environment.");
        hasFailure = true;
      }

      try {
        const config = await loadConfig(options.config);
        success(`config loaded: ${options.config}`);

        const agentTypes = new Set(Object.values(config.agents).map((agent) => agent.type));

        for (const agentType of agentTypes) {
          if (!(agentType in AGENT_EXECUTABLE_BY_TYPE)) {
            failure(`Unknown agent type "${agentType}"`);
            hasFailure = true;
            continue;
          }

          const command = resolveAgentExecutable(agentType as AgentConfig["type"]);

          if (await commandExists(command)) {
            success(`${agentType} CLI installed`);
            if (agentType === "claude") {
              info(
                "  Claude runs use headless mode (claude --bare -p). Subscription plans bill this under Agent SDK credit; see README.",
              );
            }
          } else {
            failure(`${agentType} CLI not found`);
            hasFailure = true;
          }
        }

        for (const [workflowName, rawWorkflow] of Object.entries(config.workflows)) {
          const workflow = normalizeWorkflow(rawWorkflow);
          const repoDefinition = getRepoProviderDefinition(workflow.repo.provider);
          const repoCredentials = repoDefinition.resolveCredential(workflow.repo, config.defaults);

          if (repoCredentials) {
            success(`${repoDefinition.displayName} token configured for workflow "${workflowName}"`);
            const check = await checkRepoProvider(workflow.repo, config.defaults);

            if (check.ok) {
              success(check.message);
            } else {
              failure(check.message);
              if (check.detail) {
                info(`  ${check.detail}`);
              }
              hasFailure = true;
            }
          } else {
            failure(`${repoDefinition.displayName} credentials missing for workflow "${workflowName}"`);
            info(`  ${repoDefinition.missingCredentialMessage}`);
            hasFailure = true;
          }

          const issueCheck = await checkIssueProvider(workflow.issue, config.defaults);

          if (issueCheck.ok) {
            success(`${workflow.issue.provider} issue source: ${issueCheck.message}`);
          } else {
            failure(`${workflow.issue.provider} issue source: ${issueCheck.message}`);
            if (issueCheck.detail) {
              info(`  ${issueCheck.detail}`);
            }
            hasFailure = true;
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failure(`config could not be loaded: ${message}`);
        hasFailure = true;
      }

      if (hasFailure) {
        process.exitCode = 1;
        return;
      }

      info("");
      success("Ready.");
    });
}
