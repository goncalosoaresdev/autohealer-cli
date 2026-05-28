import { homedir } from "node:os";
import { join } from "node:path";

export function defaultWorkDir(): string {
  return join(homedir(), ".autohealer");
}
