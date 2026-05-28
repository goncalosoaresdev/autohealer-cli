# Extending agent types

Step-by-step guide for AI implementers adding a new local agent CLI. This is not a backlog task; use it when extending the implemented agent runner.

## Before you start

- Read [../specs/agents-and-review.md](../specs/agents-and-review.md).
- Inspect `src/agents/agent-runner.ts` and the closest existing adapter (`claude-agent.ts`, `cursor-agent.ts`, `opencode-agent.ts`, or `gemini-agent.ts`).
- Confirm the new CLI can run non-interactively, accept instructions on stdin or through a prompt flag, and has separate safe modes for builder and reviewer behavior.
- Identify the CLI's explicit non-interactive flag before implementation, such as `--print`, `-p`, `run`, `exec`, or the provider's documented equivalent.

## 1. Add the config type

Add the new literal to `agentTypeSchema` in `src/config/schema.ts`:

```typescript
const agentTypeSchema = z.enum(["codex", "claude", "cursor", "opencode", "gemini", "<new>"]);
```

This enables:

- `agents.<name>.type: <new>`
- `agents.<name>.fallback: <new>`
- typed use through `AgentConfig["type"]`

## 2. Add the executable mapping

Update `src/agents/agent-commands.ts`:

```typescript
export const AGENT_EXECUTABLE_BY_TYPE: Record<AgentConfig["type"], string> = {
  // ...
  <new>: "<binary>",
};
```

`autohealer doctor` uses this map to check that the CLI is installed. If the new CLI has a different binary name than its config type, map the config type to the actual executable here.

## 3. Add an adapter module

Create `src/agents/<new>-agent.ts` for provider-specific command arguments and stdout parsing.

```typescript
export function buildNewAgentArgs(isReviewer: boolean): string[] {
  return isReviewer
    ? ["<reviewer-read-only-or-plan-args>"]
    : ["<builder-write-enabled-args>"];
}

export function extractNewPrintOutput(stdout: string): string | undefined {
  const trimmed = stdout.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
```

The adapter must call the agent in a non-interactive/headless mode using that CLI's respective flag or subcommand. Do not add an agent type that depends on an interactive terminal session, prompts for input after launch, or requires manual confirmation while Autohealer is running.

Builder mode may edit the workspace. Reviewer mode must be read-only or planning-only because reviewers receive `patch.diff` and should not modify files.

## 4. Wire `buildAgentCommand`

Import the adapter in `src/agents/agent-runner.ts` and add a branch in `buildAgentCommand()`:

```typescript
if (agent.type === "<new>") {
  return {
    command,
    args: buildNewAgentArgs(isReviewer),
  };
}
```

The runner already handles:

- Writing `.autohealer/` contract files
- Piping instructions on stdin
- Capturing redacted stdout/stderr logs
- Running `git diff` and `git status`
- Applying timeout and abort signals
- Sharing the global concurrency limiter

Only add runner-level special cases when the CLI truly requires them.

## 5. Add last-message extraction if needed

If the CLI does not write Autohealer's `lastMessagePath` directly, add it to `src/agents/headless-output.ts`:

```typescript
const HEADLESS_AGENT_TYPES = new Set<AgentConfig["type"]>([
  "claude",
  "cursor",
  "opencode",
  "gemini",
  "<new>",
]);
```

Then route `extractHeadlessAgentOutput()` to the adapter parser:

```typescript
case "<new>":
  return extractNewPrintOutput(stdout);
```

The extracted message is used as the agent's final summary and as a fallback source for review JSON parsing.

## 6. Preserve the contract shape

Do not change the `.autohealer/` contract unless the feature requires a broader agent-runner change.

Important files:

| File | Builder | Reviewer |
|------|---------|----------|
| `instructions.md` | Yes | Yes |
| `issue.md` | Yes | Yes |
| `patch.diff` | No | Yes |
| `review.output-schema.json` | No | Yes |
| `builder.result.json` | Expected | No |
| `review.<agent>.result.json` | No | Expected |

Builders should create a valid builder result when possible:

```json
{ "status": "fixed", "summary": "...", "required_changes": [], "notes": [] }
```

Reviewers should create valid review output:

```json
{ "status": "approved", "summary": "...", "required_changes": [] }
```

## 7. Add tests

At minimum:

| Test file | Cases |
|-----------|-------|
| `tests/agents/agent-runner.test.ts` | Builder args, reviewer args, stdin/cwd behavior |
| `tests/agents/<new>-agent.test.ts` | Output extraction and argument helpers |
| `tests/config/schema.test.ts` | Config accepts the new type and fallback |
| `tests/utils/platform-helpers.test.ts` or equivalent | Executable mapping if covered there |

Use the existing agent tests as the pattern: mock `CommandRunner`, assert the command/args, write expected `.autohealer/*result.json`, and return fake `git diff` / `git status` output.

## 8. Update docs and examples

- Add the type to [../specs/agents-and-review.md](../specs/agents-and-review.md).
- Add the type to the README agent table.
- Update `autohealer.example.yml` comments.
- Mention any billing, auth, or sandbox caveats.
- Add public docs in `../ui/app/docs/` if user-facing CLI docs list agent types.

## Verification before PR

```bash
npm run typecheck
npm test
npm run build
autohealer doctor
```

Use a sample config with the new `type` so `doctor` verifies the executable mapping and config loading path.
