# CLI commands (implemented)

Entry: `src/cli.ts` registers all commands via Commander.

Global: `.version(readCliVersion())`, optional update hint on startup (`src/update/hint.ts`).

Disable update hint: `AUTOHEALER_SKIP_UPDATE_CHECK=1`.

## Command reference

| Command | Registration | Description |
|---------|--------------|-------------|
| `init` | `commands/init.ts` | Create config + env files |
| `config validate` | `commands/config.ts` | Schema + inline secret scan |
| `config env init` | `commands/config.ts` | Global `~/.autohealer/.env` |
| `doctor` | `commands/doctor.ts` | Prerequisites check |
| `run <workflow>` | `commands/run.ts` | Single issue pipeline |
| `watch <workflow>` | `commands/watch.ts` | Poll + run loop |
| `clean [workflow]` | `commands/clean.ts` | Remove worktrees/branches |
| `runs list` | `commands/runs.ts` | List recent runs from `state.db` |
| `login` | `commands/login.ts` | Browser PKCE auth |
| `logout` | `commands/logout.ts` | Clear credentials |
| `update` | `commands/update.ts` | Self-update installed CLI |

## Common flags

| Flag | Commands | Default |
|------|----------|---------|
| `-c, --config <path>` | most | `autohealer.yml` |
| `--work-dir <path>` | run, watch, clean, runs list | `~/.autohealer` |

## init

Creates:

- `autohealer.yml` (from template)
- `~/.autohealer/.env`
- `.env.example` in project

Skips existing files unless `--force`.

Templates: `src/init/templates.ts`, `create-init-files.ts`.

## config validate

1. Load and parse YAML
2. Zod validation
3. Raw YAML inline secret detection

Exit 1 on any failure.

## doctor

Checks:

- Auth status (or dev bypass notice)
- `git` on PATH
- Global/project `.env` presence (not contents)
- Config loads
- Each workflow: repo credentials, issue credentials, provider API reachability
- Agent executables exist for configured types
- Claude billing reminder if `type: claude`

Exit 1 if any check fails.

## run

```
autohealer run <workflow> --issue <id-or-url> [--skip-review] [--force] [--dry-run]
```

Issue reference format is provider-specific (see [issue-providers.md](./issue-providers.md)).

`--dry-run` validates auth, credentials, issue fetch, and blockers, resolves the base branch, and prints the planned worktrees, agents, validation, and review steps without SQLite writes, git operations, agent runs, notifications, or pull requests.

## watch

```
autohealer watch <workflow> [--once] [--interval N] [--limit N] [--query "..."] [--skip-review]
```

Requires `issue.watch` in workflow config.

## clean

```
autohealer clean [workflow] [--issue <id>] [--dry-run] [--repos]
```

## runs list

```
autohealer runs list [--workflow <name>] [--status started|succeeded|failed] [--limit <n>] [--work-dir <path>]
```

Read-only. No auth required. Reads `<work-dir>/state.db` (default `~/.autohealer/state.db`). Newest runs first. Exit 0 when empty (`No runs found.`).

## login / logout

See [auth-and-entitlements.md](./auth-and-entitlements.md).

## update

```
autohealer update [--check] [--version vX.Y.Z]
```

Only applies to install-script installations under `~/.autohealer/install/`.

Resolves latest from R2 `latest.txt` or GitHub Releases API.

Verifies SHA256 + Ed25519 signature before install.

Cross-filesystem EXDEV fallback copies bundle when rename fails (v0.1.10+).

## Adding a new command

1. Create `src/commands/<name>.ts` with `registerXCommand(program: Command)`.
2. Import and call from `src/cli.ts`.
3. Follow existing patterns for config path, exit codes, logger helpers.
4. Add tests if non-trivial.
5. Update README, `autohealer.example.yml` if needed, public `ui/` docs for user-facing commands.
