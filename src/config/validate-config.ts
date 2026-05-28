import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { ZodError } from "zod";
import { autohealerConfigSchema } from "./schema.js";
import { detectInlineSecrets } from "./detect-inline-secrets.js";
import { interpolateEnvDeep } from "./env.js";

export type ValidationResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      errors: string[];
    };

export async function validateConfig(path: string): Promise<ValidationResult> {
  try {
    const file = await readFile(path, "utf8");
    const rawConfig = parse(file);
    const secretFindings = detectInlineSecrets(rawConfig);

    const interpolatedConfig = interpolateEnvDeep(rawConfig);
    autohealerConfigSchema.parse(interpolatedConfig);

    if (secretFindings.length > 0) {
      return {
        ok: false,
        errors: secretFindings,
      };
    }

    return { ok: true };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        ok: false,
        errors: error.issues.map((issue) => {
          const location = issue.path.length > 0 ? issue.path.join(".") : "config";
          return `${location}: ${issue.message}`;
        }),
      };
    }

    if (error instanceof Error) {
      return { ok: false, errors: [error.message] };
    }

    return { ok: false, errors: [String(error)] };
  }
}
