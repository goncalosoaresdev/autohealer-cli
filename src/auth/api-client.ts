import type { StoredCredentials, StoredUser } from "./credentials.js";

const AUTH_FETCH_TIMEOUT_MS = 15_000;

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: StoredUser;
};

export type EntitlementsResponse = {
  active: boolean;
  plan: string;
  expires_at?: string;
  features?: {
    watch?: boolean;
    max_workflows?: number | null;
  };
  reason?: string;
};

export class AuthApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
    this.body = body;
  }
}

function fetchInit(init: RequestInit): RequestInit {
  return {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(AUTH_FETCH_TIMEOUT_MS),
  };
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();

  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { raw: text };
  }
}

function errorMessage(status: number, body: unknown): string {
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
    return body.message;
  }

  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    return body.error;
  }

  if (body && typeof body === "object" && "reason" in body && typeof body.reason === "string") {
    return body.reason;
  }

  return `Autohealer API returned HTTP ${status}.`;
}

export async function exchangeCliToken(
  apiBaseUrl: string,
  input: {
    code: string;
    codeVerifier: string;
    state: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<TokenResponse> {
  const response = await fetchImpl(
    `${apiBaseUrl}/api/cli/token`,
    fetchInit({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code: input.code,
        code_verifier: input.codeVerifier,
        state: input.state,
      }),
    }),
  );

  const body = await parseJson(response);

  if (!response.ok) {
    throw new AuthApiError(errorMessage(response.status, body), response.status, body);
  }

  return body as TokenResponse;
}

export async function refreshCliToken(
  apiBaseUrl: string,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenResponse> {
  const response = await fetchImpl(
    `${apiBaseUrl}/api/cli/refresh`,
    fetchInit({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        refresh_token: refreshToken,
      }),
    }),
  );

  const body = await parseJson(response);

  if (!response.ok) {
    throw new AuthApiError(errorMessage(response.status, body), response.status, body);
  }

  return body as TokenResponse;
}

export async function fetchEntitlements(
  apiBaseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<EntitlementsResponse> {
  const response = await fetchImpl(
    `${apiBaseUrl}/api/cli/entitlements`,
    fetchInit({
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    }),
  );

  const body = await parseJson(response);

  if (!response.ok) {
    throw new AuthApiError(errorMessage(response.status, body), response.status, body);
  }

  return body as EntitlementsResponse;
}

export function tokenResponseToCredentials(apiBaseUrl: string, token: TokenResponse): StoredCredentials {
  const expiresAt = new Date(Date.now() + token.expires_in * 1000).toISOString();

  return {
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    expires_at: expiresAt,
    api_base_url: apiBaseUrl,
    user: token.user,
  };
}
