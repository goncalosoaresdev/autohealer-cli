import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { combineAbortSignals } from "./timeout-signal.js";

export type CommandResult = {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  killed?: boolean;
};

export type RunCommandOptions = {
  cwd?: string;
  input?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type CommandRunner = (
  command: string,
  args?: string[],
  options?: RunCommandOptions,
) => Promise<CommandResult>;

export function runCommand(
  command: string,
  args: string[] = [],
  options: RunCommandOptions = {},
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    let stdout = "";
    let stderr = "";
    let settled = false;
    const signals: AbortSignal[] = [];

    if (options.timeoutMs !== undefined) {
      signals.push(AbortSignal.timeout(options.timeoutMs));
    }

    if (options.signal) {
      signals.push(options.signal);
    }

    const combinedSignal = signals.length > 0 ? combineAbortSignals(...signals) : undefined;

    const finish = (result: CommandResult) => {
      if (settled) {
        return;
      }

      settled = true;
      combinedSignal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const onAbort = () => {
      if (!child?.pid) {
        finish({
          command: [command, ...args].join(" "),
          exitCode: null,
          stdout,
          stderr: combinedSignal?.reason instanceof Error ? combinedSignal.reason.message : stderr,
          killed: true,
        });
        return;
      }

      child.kill("SIGTERM");
    };

    child = spawn(command, args, {
      stdio: [options.input ? "pipe" : "ignore", "pipe", "pipe"],
      shell: false,
      cwd: options.cwd,
    });

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    if (options.input && child.stdin) {
      child.stdin.write(options.input);
      child.stdin.end();
    }

    combinedSignal?.addEventListener("abort", onAbort);

    child.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      combinedSignal?.removeEventListener("abort", onAbort);
      reject(error);
    });

    child.on("close", (exitCode) => {
      finish({
        command: [command, ...args].join(" "),
        exitCode,
        stdout,
        stderr,
        killed: combinedSignal?.aborted ?? false,
      });
    });
  });
}

export function commandExistsSync(command: string): boolean {
  if (process.platform === "win32") {
    const result = spawnSync("where.exe", [command], { encoding: "utf8", shell: false });
    return result.status === 0;
  }

  const viaCommand = spawnSync("command", ["-v", command], { encoding: "utf8", shell: false });
  if (viaCommand.status === 0) {
    return true;
  }

  const viaWhich = spawnSync("which", [command], { encoding: "utf8", shell: false });
  return viaWhich.status === 0;
}

export async function commandExists(command: string): Promise<boolean> {
  return commandExistsSync(command);
}
