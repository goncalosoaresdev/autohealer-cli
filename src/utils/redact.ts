const secretPlaceholder = "<redacted>";

export function redactSecrets(value: string, secrets: Array<string | undefined>): string {
  let result = value;

  for (const secret of secrets) {
    if (!secret || secret.length < 4) {
      continue;
    }

    for (const variant of secretVariants(secret)) {
      result = result.split(variant).join(secretPlaceholder);
    }
  }

  return result;
}

function secretVariants(secret: string): string[] {
  return [
    secret,
    encodeURIComponent(secret),
    Buffer.from(secret, "utf8").toString("base64"),
    Buffer.from(secret, "utf8").toString("base64url"),
  ];
}
