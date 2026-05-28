# Agents and review (implemented)

## Supported agent types

| `type` | Executable | Builder sandbox | Reviewer mode |
|--------|------------|-----------------|---------------|
| `codex` | `codex` | `codex exec --sandbox workspace-write` | `read-only` + `--output-schema` |
| `claude` | `claude` | `--bare -p`, `--permission-mode acceptEdits` | read-only tools + `--json-schema` |
| `cursor` | `agent` | headless args via `cursor-agent.ts` | read-only variant |
| `opencode` | `opencode` | via `opencode-agent.ts` | read-only variant |
| `gemini` | `gemini` | via `gemini-agent.ts` | read-only variant |
| `copilot` | `copilot` | `-p`, `-s`, `--no-ask-user`, write/shell tool permission | `--mode plan` |

Resolution: `src/agents/agent-commands.ts` → `resolveAgentExecutable(type)`.

Autohealer never installs these CLIs. `autohealer doctor` checks they exist on PATH.

## Agent contract (`.autohealer/` directory)

Written by `writeAgentContract()` in `src/agents/agent-contract.ts`:

| File | Purpose |
|------|---------|
| `issue.md` | Full normalized issue (stacktrace, target hints, conversation) |
| `instructions.md` | Role-specific rules piped to agent CLI |
| `patch.diff` | Reviewers only — selected candidate diff |
| `review.output-schema.json` | Reviewers only — JSON schema for structured output |
| `builder.result.json` | Builder output (or `builder.cycle-N.result.json`) |
| `review.<agent>.result.json` | Reviewer structured output |
| `*.stdout.log`, `*.stderr.log` | Redacted logs |

Instructions emphasize: fix only the issue, prefer source snippets, no broad exploration, no commit/push, no secrets in output.

## Source snippets

`src/agents/source-snippets.ts`:

- Extracts up to **3** repo-relative file paths from stacktrace + target hints.
- Loads file contents from worktree for builder prompts only.
- Reviewers do not receive snippets (read patch.diff only).

## AgentRunner flow

`src/agents/agent-runner.ts`:

1. Write contract files.
2. Build provider-specific CLI args.
3. Run via `runCommand` with stdin = instructions, optional timeout/abort signals. Copilot receives the same instructions through `-p` because its programmatic mode uses a prompt argument.
4. Codex reviewer retry: if schema error, retry without `--output-schema`.
5. Post-run: `git diff`, `git status` (excluding `.autohealer`) → `hasChanges`, `diff`.
6. Headless agents: extract last message from stdout if file empty.

## Builder selection

`selectPatchCandidate()` in `src/review/patch-selection.ts`:

Eligible: `exitCode === 0`, `hasChanges`, not cancelled, `validationPassed !== false`.

Winner: **smallest diff** (byte length), tie → earliest `completedOrder`.

## Review parsing

`parseReviewResult()` in `src/review/review-decision.ts`:

Sources tried in order:

1. `resultJson` file
2. `lastMessage` file
3. JSON extracted from stdout/stderr
4. Operational failure heuristics

Valid statuses: `approved`, `rejected`, `needs_changes`.

**Pass condition:** `reviewPassed()` — all reviewer decisions must be `approved`.

## Review cycle

`executeReviewCycles()` in `src/review/review-cycle.ts`:

```
for cycle 1..maxReviewCycles:
  run reviewers in parallel (executeReviewPhase)
  if all approved → success
  if rejected → fail
  if needs_changes and cycles remain:
    run builder revision with reviewFeedback in instructions
    require exit 0 + hasChanges
  else → fail
```

Reviewer operational failures (non-zero exit) trigger **fallback agent type** retry (same as builder fallback pattern).

## Concurrency

`AgentRunner` accepts `concurrencyLimiter` from `resolveBuilderOptions()`:

- Applies to all `agentRunner.run()` calls (builders, revisions, reviewers share the cap).

## Timeouts

- Builder/reviewer: `agent_timeout_seconds` (default 1800) via `abortSignalAfterSeconds`.
- Race mode combines race abort signal + timeout signal.

## Claude billing note

Headless `claude --bare -p` uses Agent SDK credit on subscription plans (from June 2026). Documented in README; `doctor` warns when config uses Claude.

## Copilot CLI note

`copilot` uses GitHub Copilot CLI programmatic mode: `copilot -p <instructions> -s --no-ask-user`. Builder runs grant `write,shell` tool permission so the agent can modify the isolated worktree without approval prompts. Reviewer runs add `--mode plan` and do not grant write permission.

## JSON schemas

- Builder expected result: `{ status: "fixed", summary, required_changes[], notes[] }`
- Reviewer: `{ status: "approved"|"rejected"|"needs_changes", ... }`
- Review schema file: `src/agents/review-output-schema.json`

## Adding a new agent type

See [../guides/extending-agents.md](../guides/extending-agents.md).

Summary:

1. Add to `agentTypeSchema` in `schema.ts`.
2. Add executable mapping in `agent-commands.ts`.
3. Implement `buildXAgentArgs()` + headless output extraction if needed.
4. Extend `buildAgentCommand()` switch in `agent-runner.ts`.
5. Add tests in `tests/agents/`.
6. Update `autohealer.example.yml` comment and README agent table.
