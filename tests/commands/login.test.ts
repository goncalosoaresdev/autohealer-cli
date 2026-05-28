import { describe, expect, it } from "vitest";
import { Command } from "commander";
import { LOGIN_HELP_EXAMPLES, registerLoginCommand } from "../../src/commands/login.js";

describe("login --help", () => {
  it("documents local and cloud session flags in option help", () => {
    const program = new Command();
    registerLoginCommand(program);

    const help = program.commands.find((command) => command.name() === "login")?.helpInformation() ?? "";

    expect(help).toContain("--local");
    expect(help).toContain("Local-only mode");
    expect(help).toContain("--cloud");
    expect(help).toContain("Cloud account sign-in");
    expect(help).toContain("--no-open");
    expect(help).toContain("Cloud login only");
  });

  it("includes session mode examples appended after standard help", () => {
    expect(LOGIN_HELP_EXAMPLES).toContain("Session modes:");
    expect(LOGIN_HELP_EXAMPLES).toContain("autohealer login --local");
    expect(LOGIN_HELP_EXAMPLES).toContain("autohealer login --cloud");
  });
});
