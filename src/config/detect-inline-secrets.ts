type SecretPattern = {
  name: string;
  pattern: RegExp;
};

const SECRET_PATTERNS: SecretPattern[] = [
  { name: "GitHub personal access token", pattern: /ghp_[A-Za-z0-9_]{20,}/ },
  { name: "GitHub fine-grained token", pattern: /github_pat_[A-Za-z0-9_]{20,}/ },
  { name: "Sentry auth token", pattern: /sntrys_[A-Za-z0-9_]{20,}/ },
  {
    name: "Discord webhook URL",
    pattern: /https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/,
  },
  {
    name: "Telegram bot token",
    pattern: /\d{8,}:[A-Za-z0-9_-]{30,}/,
  },
];

const ENV_REFERENCE_PATTERN = /^\$\{[A-Z0-9_]+\}$/;

export function detectInlineSecrets(value: unknown, path: string[] = []): string[] {
  const findings: string[] = [];

  if (typeof value === "string") {
    const location = path.join(".");

    if (ENV_REFERENCE_PATTERN.test(value.trim())) {
      return findings;
    }

    for (const secretPattern of SECRET_PATTERNS) {
      if (secretPattern.pattern.test(value)) {
        findings.push(
          `${location}: possible inline ${secretPattern.name} in autohealer.yml; use \${ENV_VAR} and store the value in .env instead.`,
        );
      }
    }

    return findings;
  }

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      findings.push(...detectInlineSecrets(item, [...path, String(index)]));
    }

    return findings;
  }

  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      findings.push(...detectInlineSecrets(item, [...path, key]));
    }
  }

  return findings;
}
