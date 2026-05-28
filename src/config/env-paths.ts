import { homedir } from "node:os";
import { join } from "node:path";

export function defaultAutohealerHome(): string {
  return join(homedir(), ".autohealer");
}

export function globalEnvPath(workDir: string = defaultAutohealerHome()): string {
  return join(workDir, ".env");
}

export function projectEnvPath(cwd: string = process.cwd()): string {
  return join(cwd, ".env");
}
