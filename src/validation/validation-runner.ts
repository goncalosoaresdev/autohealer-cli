import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseValidationCommand, UnsafeValidationCommandError } from "../utils/parse-command.js";
import { runCommand, type CommandRunner } from "../utils/command.js";
import { redactSecrets } from "../utils/redact.js";

export type ValidationCommandResult = {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutLogPath: string;
  stderrLogPath: string;
};

export type ValidationResult = {
  ok: boolean;
  results: ValidationCommandResult[];
};

export type RunValidationInput = {
  workspacePath: string;
  commands: string[];
  secrets?: Array<string | undefined>;
  timeoutSeconds?: number;
};

export class ValidationRunner {
  private readonly commandRunner: CommandRunner;

  constructor(commandRunner: CommandRunner = runCommand) {
    this.commandRunner = commandRunner;
  }

  async run(input: RunValidationInput): Promise<ValidationResult> {
    const results: ValidationCommandResult[] = [];
    const logDir = join(input.workspacePath, ".autohealer", "validation");
    const secrets = input.secrets ?? [];

    await mkdir(logDir, { recursive: true });

    for (const [index, command] of input.commands.entries()) {
      let parsedCommand: ReturnType<typeof parseValidationCommand>;

      try {
        parsedCommand = parseValidationCommand(command);
      } catch (error) {
        const message =
          error instanceof UnsafeValidationCommandError
            ? error.message
            : "Validation command could not be parsed safely.";

        return {
          ok: false,
          results: [
            ...results,
            {
              command,
              exitCode: 1,
              stdout: "",
              stderr: message,
              stdoutLogPath: join(logDir, `${index + 1}.stdout.log`),
              stderrLogPath: join(logDir, `${index + 1}.stderr.log`),
            },
          ],
        };
      }

      const result = await this.commandRunner(parsedCommand.executable, parsedCommand.args, {
        cwd: input.workspacePath,
        timeoutMs: input.timeoutSeconds ? input.timeoutSeconds * 1000 : undefined,
      });
      const stdout = redactSecrets(result.stdout, secrets);
      const stderr = redactSecrets(result.stderr, secrets);
      const stdoutLogPath = join(logDir, `${index + 1}.stdout.log`);
      const stderrLogPath = join(logDir, `${index + 1}.stderr.log`);

      await writeFile(stdoutLogPath, stdout, "utf8");
      await writeFile(stderrLogPath, stderr, "utf8");

      results.push({
        command,
        exitCode: result.exitCode,
        stdout,
        stderr,
        stdoutLogPath,
        stderrLogPath,
      });

      if (result.exitCode !== 0) {
        break;
      }
    }

    return {
      ok: results.every((result) => result.exitCode === 0),
      results,
    };
  }
}
