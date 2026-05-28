import type { RepoGitAuth } from "./types.js";

function gitHost(provider: RepoGitAuth["provider"]): string {
  return provider === "github" ? "github.com" : "bitbucket.org";
}

function basicAuthCredentials(auth: RepoGitAuth): { username: string; password: string } {
  if (auth.provider === "github") {
    return { username: "x-access-token", password: auth.token };
  }

  if (auth.username) {
    return { username: auth.username, password: auth.token };
  }

  return { username: "x-token-auth", password: auth.token };
}

export function buildGitAuthArgs(auth: RepoGitAuth | undefined): string[] {
  if (!auth?.token) {
    return [];
  }

  const { username, password } = basicAuthCredentials(auth);
  const encoded = Buffer.from(`${username}:${password}`, "utf8").toString("base64");

  return ["-c", `http.https://${gitHost(auth.provider)}/.extraheader=Authorization: Basic ${encoded}`];
}

export function gitAuthSecretValues(auth: RepoGitAuth | undefined): string[] {
  if (!auth?.token) {
    return [];
  }

  const { username, password } = basicAuthCredentials(auth);
  const encoded = Buffer.from(`${username}:${password}`, "utf8").toString("base64");
  const values = [auth.token, encoded];

  if (auth.username) {
    values.push(auth.username);
  }

  return values;
}
