export function buildBitbucketApiAuthorization(token: string, username?: string): string {
  if (username) {
    const encoded = Buffer.from(`${username}:${token}`, "utf8").toString("base64");
    return `Basic ${encoded}`;
  }

  return `Bearer ${token}`;
}
