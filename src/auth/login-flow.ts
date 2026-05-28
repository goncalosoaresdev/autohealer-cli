import { cliAuthUrl, resolveApiBaseUrl } from "./config.js";
import { startCliCallbackServer } from "./callback-server.js";
import { createPkcePair } from "./pkce.js";
import { exchangeCliToken, tokenResponseToCredentials } from "./api-client.js";
import { saveCloudSession } from "./session.js";
import type { StoredCredentials } from "./credentials.js";
import { openBrowser } from "./open-browser.js";

export type LoginFlowInput = {
  apiBaseUrl?: string;
  workDir?: string;
  openBrowser?: boolean;
  fetchImpl?: typeof fetch;
  onAuthUrl?: (authUrl: string) => void;
};

export type LoginFlowResult = {
  credentials: StoredCredentials;
  authUrl: string;
  callbackPort: number;
};

export async function runLoginFlow(input: LoginFlowInput = {}): Promise<LoginFlowResult> {
  const apiBaseUrl = resolveApiBaseUrl(input.apiBaseUrl);
  const pkce = createPkcePair();
  const callbackServer = await startCliCallbackServer({
    expectedState: pkce.state,
  });
  const authUrl = cliAuthUrl(apiBaseUrl, {
    state: pkce.state,
    codeChallenge: pkce.codeChallenge,
    port: callbackServer.port,
  });

  input.onAuthUrl?.(authUrl);

  if (input.openBrowser !== false) {
    try {
      await openBrowser(authUrl);
    } catch {
      // Caller can print authUrl when the browser fails to open.
    }
  }

  const callback = await callbackServer.waitForCallback();
  const token = await exchangeCliToken(
    apiBaseUrl,
    {
      code: callback.code,
      codeVerifier: pkce.codeVerifier,
      state: callback.state,
    },
    input.fetchImpl,
  );
  const credentials = tokenResponseToCredentials(apiBaseUrl, token);

  await saveCloudSession(credentials, input.workDir);

  return {
    credentials,
    authUrl,
    callbackPort: callbackServer.port,
  };
}
