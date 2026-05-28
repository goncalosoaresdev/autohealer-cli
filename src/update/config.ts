import os from "node:os";
import path from "node:path";
import { assertSafeHttpUrl } from "../utils/urls.js";

export const DEFAULT_DOWNLOAD_BASE_URL = "https://cli.getautohealer.com/releases";
export const DEFAULT_GITHUB_REPO = "goncalosoaresdev/autohealer-cli";
export const DEFAULT_RELEASE_PUBLIC_KEY_PEM = [
  "-----BEGIN PUBLIC KEY-----",
  "MCowBQYDK2VwAyEA66w+Ec9lsFMkCOVVSUmb2sQlNYenRNjiOflXgBsw2wg=",
  "-----END PUBLIC KEY-----",
].join("\n");

export function resolveDownloadBaseUrl(): string {
  const raw = process.env.AUTOHEALER_DOWNLOAD_BASE_URL ?? DEFAULT_DOWNLOAD_BASE_URL;
  return assertSafeHttpUrl(raw, "AUTOHEALER_DOWNLOAD_BASE_URL");
}

export function resolveInstallPaths(): { installRoot: string; binDir: string } {
  const home = os.homedir();

  return {
    installRoot: process.env.AUTOHEALER_INSTALL_DIR ?? path.join(home, ".autohealer", "install"),
    binDir: process.env.AUTOHEALER_BIN_DIR ?? path.join(home, ".autohealer", "bin"),
  };
}

export function isUpdateCheckSkipped(): boolean {
  return process.env.AUTOHEALER_SKIP_UPDATE_CHECK === "1";
}

export function resolveReleasePublicKeyPem(): string {
  if (process.env.AUTOHEALER_DEV_MODE === "1" && process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM) {
    return process.env.AUTOHEALER_RELEASE_PUBLIC_KEY_PEM;
  }

  return DEFAULT_RELEASE_PUBLIC_KEY_PEM;
}
