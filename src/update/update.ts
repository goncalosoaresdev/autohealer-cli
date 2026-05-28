import { createHash, createPublicKey, verify } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_GITHUB_REPO,
  resolveDownloadBaseUrl,
  resolveInstallPaths,
  resolveReleasePublicKeyPem,
} from "./config.js";
import { resolveInstalledBundleRoot, readInstalledVersion } from "./install-root.js";
import { rebuildNativeModules } from "./rebuild-native-deps.js";
import { detectPlatformArch } from "./platform.js";
import { compareVersionTags, normalizeVersionTag, withVersionPrefix } from "./version.js";
import { commandExistsSync } from "../utils/command.js";

const FETCH_TIMEOUT_MS = 15_000;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;

export type UpdateCheckResult = {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
};

export type UpdateOptions = {
  requestedVersion?: string;
  force?: boolean;
  checkOnly?: boolean;
};

export type UpdateResult = {
  updated: boolean;
  currentVersion: string;
  targetVersion: string;
};

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${url}`);
  }

  return response.text();
}

async function fetchBytes(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${url}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function resolveLatestVersionTag(): Promise<string> {
  const downloadBaseUrl = resolveDownloadBaseUrl();

  if (downloadBaseUrl) {
    const latest = (await fetchText(`${downloadBaseUrl}/latest.txt`)).trim();

    if (!latest) {
      throw new Error(`Could not read ${downloadBaseUrl}/latest.txt`);
    }

    return withVersionPrefix(latest);
  }

  const response = await fetch(`https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases/latest`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Could not resolve latest GitHub release for ${DEFAULT_GITHUB_REPO}`);
  }

  const payload = (await response.json()) as { tag_name?: string };
  if (!payload.tag_name) {
    throw new Error(`Latest GitHub release for ${DEFAULT_GITHUB_REPO} has no tag_name`);
  }

  return withVersionPrefix(payload.tag_name);
}

export async function checkForUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  const latestVersion = await resolveLatestVersionTag();

  return {
    currentVersion,
    latestVersion,
    updateAvailable: compareVersionTags(latestVersion, currentVersion) > 0,
  };
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function buildReleaseBasename(versionTag: string, platformArch: string): string {
  const versionPlain = normalizeVersionTag(versionTag);
  return `autohealer-${versionPlain}-${platformArch}`;
}

function buildReleaseUrls(versionTag: string, platformArch: string): {
  archiveUrl: string;
  checksumUrl: string;
  checksumSignatureUrl: string;
  archiveName: string;
} {
  const downloadBaseUrl = resolveDownloadBaseUrl();
  const versionPlain = normalizeVersionTag(versionTag);
  const platform = platformArch.slice(0, platformArch.lastIndexOf("-"));
  const archiveExt = platform === "win32" ? "zip" : "tar.gz";
  const archiveName = `${buildReleaseBasename(versionTag, platformArch)}.${archiveExt}`;

  if (downloadBaseUrl) {
    return {
      archiveName,
      archiveUrl: `${downloadBaseUrl}/${withVersionPrefix(versionTag)}/${archiveName}`,
      checksumUrl: `${downloadBaseUrl}/${withVersionPrefix(versionTag)}/${archiveName}.sha256`,
      checksumSignatureUrl: `${downloadBaseUrl}/${withVersionPrefix(versionTag)}/${archiveName}.sha256.sig`,
    };
  }

  return {
    archiveName,
    archiveUrl: `https://github.com/${DEFAULT_GITHUB_REPO}/releases/download/${withVersionPrefix(versionTag)}/${archiveName}`,
    checksumUrl: `https://github.com/${DEFAULT_GITHUB_REPO}/releases/download/${withVersionPrefix(versionTag)}/${archiveName}.sha256`,
    checksumSignatureUrl: `https://github.com/${DEFAULT_GITHUB_REPO}/releases/download/${withVersionPrefix(versionTag)}/${archiveName}.sha256.sig`,
  };
}

function verifyReleaseSignature(input: {
  content: string;
  signatureBase64: string;
  publicKeyPem?: string;
}): void {
  const publicKey = createPublicKey(input.publicKeyPem ?? resolveReleasePublicKeyPem());
  const signature = Buffer.from(input.signatureBase64.trim(), "base64");
  const ok = verify(null, Buffer.from(input.content, "utf8"), publicKey, signature);

  if (!ok) {
    throw new Error("Release signature verification failed");
  }
}

export async function verifyChecksum(
  archivePath: string,
  checksumUrl: string,
  checksumSignatureUrl = `${checksumUrl}.sig`,
): Promise<void> {
  let response: Response;
  let signatureResponse: Response;

  try {
    [response, signatureResponse] = await Promise.all([
      fetch(checksumUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
      fetch(checksumSignatureUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    ]);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not fetch checksum for ${path.basename(archivePath)}: ${detail}`);
  }

  if (response.status === 404) {
    throw new Error(`Checksum file is missing for ${path.basename(archivePath)}`);
  }

  if (!response.ok) {
    throw new Error(`Could not fetch checksum for ${path.basename(archivePath)} (HTTP ${response.status})`);
  }

  if (signatureResponse.status === 404) {
    throw new Error(`Checksum signature is missing for ${path.basename(archivePath)}`);
  }

  if (!signatureResponse.ok) {
    throw new Error(`Could not fetch checksum signature for ${path.basename(archivePath)} (HTTP ${signatureResponse.status})`);
  }

  const checksumContent = await response.text();
  const signatureContent = await signatureResponse.text();
  verifyReleaseSignature({
    content: checksumContent,
    signatureBase64: signatureContent,
  });

  const expected = checksumContent.trim().split(/\s+/)[0] ?? "";
  const actual = sha256(await fs.readFile(archivePath));

  if (!SHA256_HEX_PATTERN.test(expected)) {
    throw new Error(`Checksum file for ${path.basename(archivePath)} is invalid`);
  }

  if (expected !== actual) {
    throw new Error(`Checksum mismatch for ${path.basename(archivePath)}`);
  }
}

function listArchiveEntries(archivePath: string): string[] {
  if (archivePath.endsWith(".zip") && process.platform === "win32" && commandExistsSync("powershell.exe")) {
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        [
          "Add-Type -AssemblyName System.IO.Compression.FileSystem;",
          `$archive = [System.IO.Compression.ZipFile]::OpenRead('${archivePath.replace(/'/g, "''")}');`,
          "try { $archive.Entries | ForEach-Object { $_.FullName } } finally { $archive.Dispose() }",
        ].join(" "),
      ],
      { encoding: "utf8" },
    );

    if (result.status !== 0) {
      throw new Error(result.stderr?.trim() || "Failed to inspect zip archive with PowerShell");
    }

    return result.stdout.split(/\r?\n/).filter(Boolean);
  }

  const result = spawnSync("tar", ["-tf", archivePath], {
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || "Failed to inspect release archive");
  }

  return result.stdout.split(/\r?\n/).filter(Boolean);
}

function validateArchiveEntries(archivePath: string): void {
  const expectedRoot = archiveBaseName(archivePath);
  const entries = listArchiveEntries(archivePath);

  if (entries.length === 0) {
    throw new Error("Release archive is empty");
  }

  for (const entry of entries) {
    const normalized = entry.replace(/\\/g, "/").replace(/\/+$/g, "");
    const parts = normalized.split("/").filter(Boolean);

    if (
      normalized.startsWith("/") ||
      parts.length === 0 ||
      parts[0] !== expectedRoot ||
      parts.includes("..")
    ) {
      throw new Error(`Release archive contains unsafe path: ${entry}`);
    }
  }
}

export function archiveBaseName(archivePath: string): string {
  const name = path.basename(archivePath);
  if (name.endsWith(".tar.gz")) {
    return name.slice(0, -".tar.gz".length);
  }

  if (name.endsWith(".zip")) {
    return name.slice(0, -".zip".length);
  }

  return name;
}

async function extractZipArchive(archivePath: string, installRoot: string): Promise<string> {
  if (process.platform === "win32" && commandExistsSync("powershell.exe")) {
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${installRoot.replace(/'/g, "''")}' -Force`,
      ],
      { encoding: "utf8" },
    );

    if (result.status !== 0) {
      throw new Error(result.stderr?.trim() || "Failed to extract zip archive with PowerShell");
    }

    return path.join(installRoot, archiveBaseName(archivePath));
  }

  const tarResult = spawnSync("tar", ["-xf", archivePath, "-C", installRoot], {
    encoding: "utf8",
  });

  if (tarResult.status === 0) {
    return path.join(installRoot, archiveBaseName(archivePath));
  }

  throw new Error(tarResult.stderr?.trim() || "Failed to extract zip archive");
}

async function extractArchive(archivePath: string, installRoot: string): Promise<string> {
  await fs.mkdir(installRoot, { recursive: true });
  validateArchiveEntries(archivePath);

  if (archivePath.endsWith(".zip")) {
    return extractZipArchive(archivePath, installRoot);
  }

  const result = spawnSync("tar", ["-xzf", archivePath, "-C", installRoot], {
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || "Failed to extract release archive");
  }

  return path.join(installRoot, archiveBaseName(archivePath));
}

async function assertNoSymlinks(directory: string): Promise<void> {
  const entries = await fs.readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    const stat = await fs.lstat(fullPath);

    if (stat.isSymbolicLink()) {
      throw new Error(`Release archive contains symbolic link: ${fullPath}`);
    }

    if (entry.isDirectory()) {
      await assertNoSymlinks(fullPath);
    }
  }
}

async function assertExpectedBundleLayout(directory: string): Promise<void> {
  const cliEntry = path.join(directory, "dist", "cli.js");
  const launcher = path.join(directory, "bin", "autohealer");

  try {
    const [cliStat, launcherStat] = await Promise.all([
      fs.stat(cliEntry),
      fs.stat(launcher),
    ]);

    if (!cliStat.isFile() || !launcherStat.isFile()) {
      throw new Error("Release archive has an invalid bundle layout");
    }
  } catch {
    throw new Error("Release archive has an invalid bundle layout");
  }
}

async function replaceSymlink(linkPath: string, target: string, type: "dir" | "file"): Promise<void> {
  await fs.rm(linkPath, { recursive: true, force: true });
  await fs.symlink(target, linkPath, type);
}

function isCrossDeviceRenameError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EXDEV";
}

export async function moveDirectoryIntoPlace(source: string, target: string): Promise<void> {
  await fs.rm(target, { recursive: true, force: true });

  try {
    await fs.rename(source, target);
    return;
  } catch (error) {
    if (!isCrossDeviceRenameError(error)) {
      throw error;
    }
  }

  await fs.cp(source, target, { recursive: true });
  await fs.rm(source, { recursive: true, force: true });
}

export async function runUpdate(options: UpdateOptions = {}): Promise<UpdateResult> {
  const bundleRoot = resolveInstalledBundleRoot();
  if (!bundleRoot) {
    throw new Error(
      'Autohealer was not installed via the install script. Install or update with:\n  curl -fsSL https://cli.getautohealer.com/install.sh | bash',
    );
  }

  const currentVersion = readInstalledVersion(bundleRoot);
  const platformArch = detectPlatformArch().id;
  const targetVersion = withVersionPrefix(options.requestedVersion ?? (await resolveLatestVersionTag()));

  if (!options.force && compareVersionTags(targetVersion, currentVersion) <= 0) {
    return {
      updated: false,
      currentVersion,
      targetVersion,
    };
  }

  if (options.checkOnly) {
    return {
      updated: compareVersionTags(targetVersion, currentVersion) > 0,
      currentVersion,
      targetVersion,
    };
  }

  const { installRoot, binDir } = resolveInstallPaths();
  const { archiveUrl, checksumUrl, checksumSignatureUrl, archiveName } = buildReleaseUrls(targetVersion, platformArch);
  await fs.mkdir(installRoot, { recursive: true });
  const tmpParent = path.join(installRoot, ".tmp");
  await fs.mkdir(tmpParent, { recursive: true });
  const tmpDir = await fs.mkdtemp(path.join(tmpParent, "autohealer-update-"));
  const archivePath = path.join(tmpDir, archiveName);
  const extractRoot = path.join(tmpDir, "extract");

  try {
    const archiveBytes = await fetchBytes(archiveUrl);
    await fs.writeFile(archivePath, archiveBytes);
    await verifyChecksum(archivePath, checksumUrl, checksumSignatureUrl);

    const extractedDir = await extractArchive(archivePath, extractRoot);
    await assertNoSymlinks(extractedDir);
    await assertExpectedBundleLayout(extractedDir);

    const versionedTarget = path.join(installRoot, `${withVersionPrefix(targetVersion)}-${platformArch}`);

    await moveDirectoryIntoPlace(extractedDir, versionedTarget);
    await rebuildNativeModules(versionedTarget);

    await replaceSymlink(path.join(installRoot, "current"), versionedTarget, "dir");
    await fs.mkdir(binDir, { recursive: true });
    await replaceSymlink(
      path.join(binDir, "autohealer"),
      path.join(installRoot, "current", "bin", "autohealer"),
      "file",
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  return {
    updated: true,
    currentVersion,
    targetVersion,
  };
}
