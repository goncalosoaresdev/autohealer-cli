export {
  checkForUpdate,
  resolveLatestVersionTag,
  runUpdate,
  type UpdateCheckResult,
  type UpdateOptions,
  type UpdateResult,
} from "./update.js";
export {
  DEFAULT_DOWNLOAD_BASE_URL,
  isUpdateCheckSkipped,
  resolveDownloadBaseUrl,
  resolveInstallPaths,
} from "./config.js";
export { detectPlatformArch } from "./platform.js";
export { compareVersionTags, normalizeVersionTag, withVersionPrefix } from "./version.js";
export { readInstalledVersion, resolveInstalledBundleRoot } from "./install-root.js";
export { maybePrintUpdateHint, resolveCliSubcommand, shouldRunUpdateHintOnInit } from "./hint.js";
