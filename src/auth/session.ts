import { readFile, writeFile, mkdir } from "node:fs/promises";
import {
  clearCredentials,
  credentialsPath,
  loadCredentials,
  saveCredentials,
  type StoredCredentials,
} from "./credentials.js";
import { defaultWorkDir } from "../paths.js";

export type LocalSession = {
  mode: "local";
  created_at: string;
};

export type CloudSession = StoredCredentials & {
  mode: "cloud";
};

export type StoredSession = LocalSession | CloudSession;

export function isLocalSession(session: StoredSession): session is LocalSession {
  return session.mode === "local";
}

export function isCloudSession(session: StoredSession): session is CloudSession {
  return session.mode === "cloud";
}

export async function loadSession(workDir: string = defaultWorkDir()): Promise<StoredSession | undefined> {
  try {
    const raw = await readFile(credentialsPath(workDir), "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    if (parsed.mode === "local") {
      if (typeof parsed.created_at !== "string") {
        return undefined;
      }

      return {
        mode: "local",
        created_at: parsed.created_at,
      };
    }

    const cloud = await loadCredentials(workDir);

    if (!cloud) {
      return undefined;
    }

    return {
      mode: "cloud",
      ...cloud,
    };
  } catch {
    return undefined;
  }
}

export async function saveLocalSession(workDir: string = defaultWorkDir()): Promise<LocalSession> {
  const session: LocalSession = {
    mode: "local",
    created_at: new Date().toISOString(),
  };

  await mkdir(workDir, { recursive: true, mode: 0o700 });
  await writeFile(credentialsPath(workDir), `${JSON.stringify(session, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });

  return session;
}

export async function saveCloudSession(
  credentials: StoredCredentials,
  workDir: string = defaultWorkDir(),
): Promise<CloudSession> {
  await saveCredentials(credentials, workDir);

  return {
    mode: "cloud",
    ...credentials,
  };
}

export async function clearSession(workDir: string = defaultWorkDir()): Promise<void> {
  await clearCredentials(workDir);
}
