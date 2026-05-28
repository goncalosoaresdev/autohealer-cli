import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { globalEnvPath, projectEnvPath } from "./env-paths.js";

export const AUTOHEALER_SECRET_ENV_VARS = [
  "GITHUB_TOKEN",
  "BITBUCKET_TOKEN",
  "BITBUCKET_USERNAME",
  "JIRA_EMAIL",
  "JIRA_TOKEN",
  "SENTRY_TOKEN",
  "DISCORD_BOT_TOKEN",
  "DISCORD_WEBHOOK_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
] as const;

export function hasShellEnvSecrets(env: NodeJS.ProcessEnv = process.env): boolean {
  return AUTOHEALER_SECRET_ENV_VARS.some((key) => {
    const value = env[key];
    return value !== undefined && value !== "";
  });
}

export type LoadEnvResult = {
  globalPath: string;
  projectPath: string;
  globalExists: boolean;
  projectExists: boolean;
  appliedKeys: string[];
};

function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) {
    return {};
  }

  try {
    return parse(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

export function mergeEnvLayers(
  shellEnv: NodeJS.ProcessEnv,
  globalVars: Record<string, string>,
  projectVars: Record<string, string>,
): Record<string, string> {
  const fromFiles = { ...globalVars, ...projectVars };
  const applied: Record<string, string> = {};

  for (const [key, value] of Object.entries(fromFiles)) {
    if (shellEnv[key] === undefined) {
      applied[key] = value;
    }
  }

  return applied;
}

export function loadLayeredEnv(options: { cwd?: string; workDir?: string } = {}): LoadEnvResult {
  const cwd = options.cwd ?? process.cwd();
  const globalPath = globalEnvPath(options.workDir);
  const projectPath = projectEnvPath(cwd);
  const applied = mergeEnvLayers(process.env, readEnvFile(globalPath), readEnvFile(projectPath));

  for (const [key, value] of Object.entries(applied)) {
    process.env[key] = value;
  }

  return {
    globalPath,
    projectPath,
    globalExists: existsSync(globalPath),
    projectExists: existsSync(projectPath),
    appliedKeys: Object.keys(applied),
  };
}
