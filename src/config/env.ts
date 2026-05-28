const envPattern = /\$\{([A-Z0-9_]+)\}/gi;

export function interpolateEnv(value: string, env: NodeJS.ProcessEnv = process.env): string {
  return value.replace(envPattern, (_, name: string) => env[name] ?? "");
}

export function interpolateEnvDeep<T>(value: T, env: NodeJS.ProcessEnv = process.env): T {
  if (typeof value === "string") {
    return interpolateEnv(value, env) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => interpolateEnvDeep(item, env)) as T;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, interpolateEnvDeep(item, env)]),
    ) as T;
  }

  return value;
}
