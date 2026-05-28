import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts"],
  clean: true,
  dts: true,
  format: ["esm"],
  sourcemap: true,
  splitting: false,
  external: ["better-sqlite3"],
});
