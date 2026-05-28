import { execFile } from "node:child_process";
import { assertSafeHttpUrl } from "../utils/urls.js";

export async function openBrowser(url: string): Promise<void> {
  const safeUrl = assertSafeHttpUrl(url, "Browser URL");
  const platform = process.platform;

  if (platform === "darwin") {
    await execFileAsync("open", [safeUrl]);
    return;
  }

  if (platform === "win32") {
    await execFileAsync("cmd", ["/c", "start", "", safeUrl]);
    return;
  }

  await execFileAsync("xdg-open", [safeUrl]);
}

function execFileAsync(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
