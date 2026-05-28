import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let cachedVersion: string | undefined;

export function readCliVersion(): string {
  if (cachedVersion) {
    return cachedVersion;
  }

  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const packagePath = join(moduleDir, "..", "package.json");
  const pkg = JSON.parse(readFileSync(packagePath, "utf8")) as { version?: string };

  if (!pkg.version) {
    throw new Error(`Missing version in ${packagePath}`);
  }

  cachedVersion = pkg.version;
  return cachedVersion;
}
