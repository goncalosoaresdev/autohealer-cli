import os from "node:os";

export type PlatformArch = {
  platform: "darwin" | "linux" | "win32";
  arch: "arm64" | "x64";
  id: string;
};

export function detectPlatformArch(): PlatformArch {
  const platform = os.platform();
  const arch = os.arch();

  let mappedPlatform: PlatformArch["platform"];
  switch (platform) {
    case "darwin":
      mappedPlatform = "darwin";
      break;
    case "linux":
      mappedPlatform = "linux";
      break;
    case "win32":
      mappedPlatform = "win32";
      break;
    default:
      throw new Error(`Unsupported operating system: ${platform}`);
  }

  let mappedArch: PlatformArch["arch"];
  switch (arch) {
    case "arm64":
      mappedArch = "arm64";
      break;
    case "x64":
      mappedArch = "x64";
      break;
    default:
      throw new Error(`Unsupported CPU architecture: ${arch}`);
  }

  if (mappedPlatform === "win32") {
    throw new Error(
      "Native Windows is not supported for in-place updates. Use WSL, Git Bash, or curl the install script.",
    );
  }

  return {
    platform: mappedPlatform,
    arch: mappedArch,
    id: `${mappedPlatform}-${mappedArch}`,
  };
}
