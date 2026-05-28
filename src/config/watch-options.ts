function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

export function resolveBaseWatchOptions(input: {
  cli: { interval?: string; limit?: string };
  watch?: {
    interval_seconds?: number;
    limit?: number;
    in_progress_stale_minutes?: number;
  };
  defaultLimit?: number;
}): {
  intervalSeconds: number;
  limit: number;
  inProgressStaleMinutes: number;
} {
  const watch = input.watch;

  return {
    intervalSeconds: parsePositiveInt(input.cli.interval, watch?.interval_seconds ?? 300),
    limit: parsePositiveInt(input.cli.limit, watch?.limit ?? input.defaultLimit ?? 10),
    inProgressStaleMinutes: watch?.in_progress_stale_minutes ?? 720,
  };
}
