export function assertSafeHttpUrl(input: string, label: string): string {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }

  if (url.protocol === "https:") {
    return url.toString().replace(/\/+$/, "");
  }

  if (url.protocol === "http:" && isLocalhost(url.hostname)) {
    return url.toString().replace(/\/+$/, "");
  }

  throw new Error(`${label} must use HTTPS, except localhost development URLs.`);
}

export function isLocalhost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}
