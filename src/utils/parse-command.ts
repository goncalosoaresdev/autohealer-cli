const UNSAFE_SHELL_PATTERN = /[|&;<>$`\\]|(?:\$\(|\$\{)/;

export class UnsafeValidationCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeValidationCommandError";
  }
}

export function parseValidationCommand(command: string): { executable: string; args: string[] } {
  const trimmed = command.trim();

  if (!trimmed) {
    throw new UnsafeValidationCommandError("Validation command cannot be empty.");
  }

  if (UNSAFE_SHELL_PATTERN.test(trimmed)) {
    throw new UnsafeValidationCommandError(
      [
        "Validation command uses unsupported shell syntax.",
        "Use a single command with arguments only, for example: npm test or php artisan test --no-interaction.",
        `Received: ${trimmed}`,
      ].join(" "),
    );
  }

  const argv = splitCommand(trimmed);

  if (argv.length === 0) {
    throw new UnsafeValidationCommandError("Validation command cannot be empty.");
  }

  return {
    executable: argv[0]!,
    args: argv.slice(1),
  };
}

function splitCommand(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (const character of command) {
    if (quote) {
      if (character === quote) {
        quote = null;
        continue;
      }

      current += character;
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }

    if (/\s/.test(character)) {
      if (current) {
        tokens.push(current);
        current = "";
      }

      continue;
    }

    current += character;
  }

  if (quote) {
    throw new UnsafeValidationCommandError("Validation command contains an unclosed quote.");
  }

  if (current) {
    tokens.push(current);
  }

  return tokens;
}
