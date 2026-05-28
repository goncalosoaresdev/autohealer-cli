import { authSkipBlockedMessage, isAuthSkipped } from "./config.js";
import {
  AuthApiError,
  fetchEntitlements,
  refreshCliToken,
  tokenResponseToCredentials,
} from "./api-client.js";
import {
  credentialsExpired,
  loadCredentials,
  saveCredentials,
  type StoredCredentials,
} from "./credentials.js";
import { isLocalSession, loadSession, type StoredSession } from "./session.js";

export class NotAuthenticatedError extends Error {
  constructor(
    message = 'Not signed in. Run "autohealer login --local" for local-only mode, or "autohealer login" for cloud.',
  ) {
    super(message);
    this.name = "NotAuthenticatedError";
  }
}

export class NotEntitledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotEntitledError";
  }
}

export type AuthStatus = {
  loggedIn: boolean;
  sessionMode?: StoredSession["mode"];
  email?: string;
  plan?: string;
  expiresAt?: string;
  apiBaseUrl?: string;
  entitled?: boolean;
  skipAuth: boolean;
};

async function refreshCredentials(credentials: StoredCredentials, workDir?: string): Promise<StoredCredentials> {
  try {
    const refreshed = await refreshCliToken(credentials.api_base_url, credentials.refresh_token);
    const updatedCredentials = tokenResponseToCredentials(credentials.api_base_url, refreshed);
    await saveCredentials(updatedCredentials, workDir);
    return updatedCredentials;
  } catch (error) {
    if (error instanceof AuthApiError && (error.status === 401 || error.status === 403)) {
      throw new NotAuthenticatedError();
    }

    throw error;
  }
}

export async function getAuthStatus(workDir?: string): Promise<AuthStatus> {
  if (isAuthSkipped()) {
    return {
      loggedIn: false,
      skipAuth: true,
    };
  }

  const session = await loadSession(workDir);

  if (session && isLocalSession(session)) {
    return {
      loggedIn: true,
      sessionMode: "local",
      plan: "local",
      entitled: true,
      skipAuth: false,
    };
  }

  try {
    const credentials = await ensureAuthenticated(workDir);

    if (!credentials) {
      return {
        loggedIn: false,
        skipAuth: false,
      };
    }

    try {
      const entitled = await ensureEntitled(credentials, workDir);

      return {
        loggedIn: true,
        sessionMode: "cloud",
        email: credentials.user.email,
        plan: entitled.plan,
        expiresAt: credentials.expires_at,
        apiBaseUrl: credentials.api_base_url,
        entitled: entitled.active,
        skipAuth: false,
      };
    } catch (error) {
      if (error instanceof NotEntitledError) {
        return {
          loggedIn: true,
          sessionMode: "cloud",
          email: credentials.user.email,
          plan: credentials.user.plan,
          expiresAt: credentials.expires_at,
          apiBaseUrl: credentials.api_base_url,
          entitled: false,
          skipAuth: false,
        };
      }

      throw error;
    }
  } catch (error) {
    if (error instanceof NotAuthenticatedError) {
      return {
        loggedIn: false,
        skipAuth: false,
      };
    }

    throw error;
  }
}

export async function ensureAuthenticated(workDir?: string): Promise<StoredCredentials | undefined> {
  const blockedBypass = authSkipBlockedMessage();
  if (blockedBypass) {
    throw new NotAuthenticatedError(blockedBypass);
  }

  if (isAuthSkipped()) {
    return undefined;
  }

  let credentials = await loadCredentials(workDir);

  if (!credentials) {
    throw new NotAuthenticatedError();
  }

  if (!credentialsExpired(credentials)) {
    return credentials;
  }

  return refreshCredentials(credentials, workDir);
}

export async function ensureLocalOrCloudSession(workDir?: string): Promise<void> {
  const blockedBypass = authSkipBlockedMessage();
  if (blockedBypass) {
    throw new NotAuthenticatedError(blockedBypass);
  }

  if (isAuthSkipped()) {
    return;
  }

  const session = await loadSession(workDir);

  if (!session) {
    throw new NotAuthenticatedError();
  }

  if (isLocalSession(session)) {
    return;
  }

  await ensureEntitled(session, workDir);
}

export async function ensureCloudSession(workDir?: string): Promise<StoredCredentials> {
  const blockedBypass = authSkipBlockedMessage();
  if (blockedBypass) {
    throw new NotAuthenticatedError(blockedBypass);
  }

  if (isAuthSkipped()) {
    throw new NotAuthenticatedError(
      'Cloud features require "autohealer login" (cloud account). Development bypass is active only for local commands.',
    );
  }

  const session = await loadSession(workDir);

  if (!session) {
    throw new NotAuthenticatedError();
  }

  if (isLocalSession(session)) {
    throw new NotAuthenticatedError(
      'Cloud features require "autohealer login" (cloud account). You are signed in with local-only mode.',
    );
  }

  await ensureEntitled(session, workDir);
  return session;
}

export async function ensureEntitled(
  credentials?: StoredCredentials,
  workDir?: string,
): Promise<{ active: boolean; plan: string }> {
  const blockedBypass = authSkipBlockedMessage();
  if (blockedBypass) {
    throw new NotEntitledError(blockedBypass);
  }

  if (isAuthSkipped()) {
    return { active: true, plan: "development" };
  }

  let resolved = credentials ?? (await ensureAuthenticated(workDir));

  if (!resolved) {
    throw new NotAuthenticatedError();
  }

  let entitlements;

  try {
    entitlements = await fetchEntitlements(resolved.api_base_url, resolved.access_token);
  } catch (error) {
    if (error instanceof AuthApiError && error.status === 401) {
      resolved = await refreshCredentials(resolved, workDir);
      try {
        entitlements = await fetchEntitlements(resolved.api_base_url, resolved.access_token);
      } catch (retryError) {
        if (retryError instanceof AuthApiError && retryError.status === 401) {
          throw new NotAuthenticatedError();
        }

        throw retryError;
      }
    } else if (error instanceof AuthApiError && error.status === 403) {
      const reason =
        error.body && typeof error.body === "object" && "reason" in error.body
          ? String(error.body.reason)
          : undefined;

      throw new NotEntitledError(
        reason
          ? `Autohealer CLI access inactive: ${reason}. Sign in again at ${resolved.api_base_url}/sign-in.`
          : `Autohealer CLI access inactive. Sign in again at ${resolved.api_base_url}/sign-in.`,
      );
    } else {
      throw error;
    }
  }

  if (!entitlements.active) {
    throw new NotEntitledError(
      entitlements.reason
        ? `Autohealer CLI access inactive: ${entitlements.reason}. Sign in again at ${resolved.api_base_url}/sign-in.`
        : `Autohealer CLI access inactive. Sign in again at ${resolved.api_base_url}/sign-in.`,
    );
  }

  return {
    active: true,
    plan: entitlements.plan,
  };
}
