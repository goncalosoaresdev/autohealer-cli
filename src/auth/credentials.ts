import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defaultWorkDir } from "../paths.js";

export type StoredUser = {
  id: string;
  email: string;
  plan: string;
};

export type StoredCredentials = {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  api_base_url: string;
  user: StoredUser;
};

export function credentialsPath(workDir: string = defaultWorkDir()): string {
  return join(workDir, "credentials.json");
}

export async function loadCredentials(workDir?: string): Promise<StoredCredentials | undefined> {
  try {
    const raw = await readFile(credentialsPath(workDir), "utf8");
    const parsed = JSON.parse(raw) as StoredCredentials & { mode?: string };

    if (parsed.mode === "local") {
      return undefined;
    }

    if (
      typeof parsed.access_token !== "string" ||
      typeof parsed.refresh_token !== "string" ||
      typeof parsed.expires_at !== "string" ||
      typeof parsed.api_base_url !== "string" ||
      !parsed.user ||
      typeof parsed.user.email !== "string"
    ) {
      return undefined;
    }

    return {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: parsed.expires_at,
      api_base_url: parsed.api_base_url,
      user: parsed.user,
    };
  } catch {
    return undefined;
  }
}

export async function saveCredentials(
  credentials: StoredCredentials,
  workDir: string = defaultWorkDir(),
): Promise<void> {
  await mkdir(workDir, { recursive: true, mode: 0o700 });
  await writeFile(
    credentialsPath(workDir),
    `${JSON.stringify({ mode: "cloud", ...credentials }, null, 2)}\n`,
    {
      encoding: "utf8",
      mode: 0o600,
    },
  );
}

export async function clearCredentials(workDir: string = defaultWorkDir()): Promise<void> {
  try {
    await rm(credentialsPath(workDir));
  } catch {
    // Ignore missing file.
  }
}

export function credentialsExpired(credentials: StoredCredentials, skewSeconds = 60): boolean {
  const expiresAt = Date.parse(credentials.expires_at);

  if (!Number.isFinite(expiresAt)) {
    return true;
  }

  return expiresAt <= Date.now() + skewSeconds * 1000;
}
