import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export type CliCallbackResult = {
  code: string;
  state: string;
};

export type CliCallbackServer = {
  port: number;
  waitForCallback: () => Promise<CliCallbackResult>;
  close: () => void;
};

export class CliCallbackTimeoutError extends Error {
  constructor() {
    super("Timed out waiting for browser login. Try autohealer login again.");
    this.name = "CliCallbackTimeoutError";
  }
}

export class CliCallbackStateError extends Error {
  constructor() {
    super("Login callback state did not match. Try autohealer login again.");
    this.name = "CliCallbackStateError";
  }
}

export async function startCliCallbackServer(input: {
  expectedState: string;
  timeoutMs?: number;
}): Promise<CliCallbackServer> {
  const timeoutMs = input.timeoutMs ?? 120_000;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    let callbackResolve: ((result: CliCallbackResult) => void) | undefined;
    let callbackReject: ((error: Error) => void) | undefined;

    const server: Server = createServer((request, response) => {
      void (async () => {
        try {
          if (!request.url?.startsWith("/callback")) {
            response.statusCode = 404;
            response.end("Not found");
            return;
          }

          const url = new URL(request.url, "http://127.0.0.1");
          const code = url.searchParams.get("code");
          const state = url.searchParams.get("state");

          if (!code || !state) {
            response.statusCode = 400;
            response.end("Missing code or state.");
            return;
          }

          if (state !== input.expectedState) {
            response.statusCode = 400;
            response.end("Invalid state.");
            callbackReject?.(new CliCallbackStateError());
            return;
          }

          response.statusCode = 200;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.end(
            "<!DOCTYPE html><html><body><p>Login complete. You can close this tab and return to your terminal.</p></body></html>",
          );

          callbackResolve?.({ code, state });
        } catch (error) {
          callbackReject?.(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });

    const close = () => {
      if (timer) {
        clearTimeout(timer);
      }

      server.close();
    };

    server.on("error", (error) => {
      if (settled) {
        callbackReject?.(error);
        return;
      }

      settled = true;
      close();
      reject(error);
    });

    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      if (!address || typeof address === "string") {
        settled = true;
        close();
        reject(new Error("Could not bind local callback server."));
        return;
      }

      const port = (address as AddressInfo).port;

      settled = true;
      resolve({
        port,
        waitForCallback: () =>
          new Promise<CliCallbackResult>((resolveCallback, rejectCallback) => {
            callbackResolve = (result) => {
              close();
              resolveCallback(result);
            };
            callbackReject = (error) => {
              close();
              rejectCallback(error);
            };

            timer = setTimeout(() => {
              callbackReject?.(new CliCallbackTimeoutError());
            }, timeoutMs);
          }),
        close,
      });
    });
  });
}
