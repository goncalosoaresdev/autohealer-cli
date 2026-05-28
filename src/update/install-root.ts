import fs from "node:fs";
import path from "node:path";

export function resolveInstalledBundleRoot(entryPath: string | undefined = process.argv[1]): string | null {
  if (!entryPath) {
    return null;
  }

  const resolvedEntry = path.resolve(entryPath);
  const distDir = path.dirname(resolvedEntry);

  if (path.basename(distDir) !== "dist" || path.basename(resolvedEntry) !== "cli.js") {
    return null;
  }

  const bundleRoot = path.dirname(distDir);
  const installMarker = `${path.sep}.autohealer${path.sep}install${path.sep}`;

  if (!bundleRoot.includes(installMarker)) {
    return null;
  }

  return bundleRoot;
}

export function readInstalledVersion(bundleRoot: string): string {
  const packagePath = path.join(bundleRoot, "package.json");
  const raw = fs.readFileSync(packagePath, "utf8");
  const parsed = JSON.parse(raw) as { version?: string };

  if (!parsed.version) {
    throw new Error(`Missing version in ${packagePath}`);
  }

  return parsed.version;
}
