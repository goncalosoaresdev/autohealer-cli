import { assertSafeHttpUrl } from "../utils/urls.js";

const DEFAULT_API_URL = "https://app.autohealer.com";

export function resolveApiBaseUrl(override?: string): string {
  const raw = override ?? process.env.AUTOHEALER_API_URL ?? DEFAULT_API_URL;

  return assertSafeHttpUrl(raw, "AUTOHEALER_API_URL");
}

export function isAuthSkipped(): boolean {
  return process.env.AUTOHEALER_SKIP_AUTH === "1" && process.env.AUTOHEALER_DEV_MODE === "1";
}

export function isAuthSkipRequested(): boolean {
  return process.env.AUTOHEALER_SKIP_AUTH === "1";
}

export function authSkipBlockedMessage(): string | undefined {
  if (process.env.AUTOHEALER_SKIP_AUTH !== "1" || process.env.AUTOHEALER_DEV_MODE === "1") {
    return undefined;
  }

  return "AUTOHEALER_SKIP_AUTH requires AUTOHEALER_DEV_MODE=1 and is only intended for local development.";
}

export function cliAuthUrl(apiBaseUrl: string, params: {
  state: string;
  codeChallenge: string;
  port: number;
}): string {
  const url = new URL("/cli/auth", apiBaseUrl);
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("port", String(params.port));

  return url.toString();
}
