#!/usr/bin/env node
import "./bootstrap/env.js";
import { Command } from "commander";
import { registerConfigCommand } from "./commands/config.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { registerInitCommand } from "./commands/init.js";
import { registerRunCommand } from "./commands/run.js";
import { registerWatchCommand } from "./commands/watch.js";
import { registerCleanCommand } from "./commands/clean.js";
import { registerRunsCommand } from "./commands/runs.js";
import { registerLoginCommand } from "./commands/login.js";
import { registerLogoutCommand } from "./commands/logout.js";
import { registerUpdateCommand } from "./commands/update.js";
import { maybePrintUpdateHint, shouldRunUpdateHintOnInit } from "./update/hint.js";
import { readCliVersion } from "./version.js";

const program = new Command();

program
  .name("autohealer")
  .description("Turn production issues into pull requests using local agent CLIs.")
  .version(readCliVersion());

registerConfigCommand(program);
registerDoctorCommand(program);
registerInitCommand(program);
registerRunCommand(program);
registerWatchCommand(program);
registerCleanCommand(program);
registerRunsCommand(program);
registerLoginCommand(program);
registerLogoutCommand(program);
registerUpdateCommand(program);

if (shouldRunUpdateHintOnInit(process.argv)) {
  void maybePrintUpdateHint();
}

program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
