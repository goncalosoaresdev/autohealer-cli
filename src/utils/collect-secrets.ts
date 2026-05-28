export function collectRunSecrets(input: {
  extraSecrets?: Array<string | undefined>;
}): string[] {
  const secrets: string[] = [];

  for (const secret of input.extraSecrets ?? []) {
    if (secret) {
      secrets.push(secret);
    }
  }

  return secrets;
}
