import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { interpolateEnvDeep } from "./env.js";
import { autohealerConfigSchema, type AutohealerConfig } from "./schema.js";

export type LoadConfigOptions = {
  env?: NodeJS.ProcessEnv;
};

export async function loadConfig(path: string, options: LoadConfigOptions = {}): Promise<AutohealerConfig> {
  const file = await readFile(path, "utf8");
  const rawConfig = parse(file);
  const interpolatedConfig = interpolateEnvDeep(rawConfig, options.env);

  return autohealerConfigSchema.parse(interpolatedConfig);
}
