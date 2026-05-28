export function parseDiscordThreadReference(reference: string): string {
  const trimmed = reference.trim();

  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/\/channels\/\d+\/\d+\/(\d+)/);

    if (match?.[1]) {
      return match[1];
    }
  } catch {
    // Fall through to the actionable error below.
  }

  throw new Error(
    [
      "Invalid Discord thread reference.",
      "Use the numeric thread id or paste the full Discord thread URL containing /channels/<guild>/<forum>/<thread>/.",
    ].join(" "),
  );
}
