# Contributing

Thanks for working on Autohealer.

GitHub Issues are for bugs and feature requests. Please report security vulnerabilities through GitHub Security Advisories, not public issues.

## Development Setup

```bash
npm install
npm run build
npm run dev -- --help
```

Use local mode for development without an Autohealer cloud account:

```bash
autohealer login --local
```

Configuration is local:

- Start from `autohealer.example.yml` or run `autohealer init`.
- Keep `autohealer.yml` out of git.
- Keep `.env` out of git.
- Prefer `~/.autohealer/.env` or shell exports for tokens.

## Verification

Run before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
```

## Architecture Rules

- Follow the existing TypeScript and ESM patterns.
- Keep provider-specific logic inside provider, repository, or notification definitions.
- Use registry abstractions instead of branching on provider IDs in command handlers.
- Keep agent CLIs non-interactive/headless.
- Do not commit, push, or mutate unrelated files from agent code.
- Keep secrets out of logs and user-facing output.
- Keep changes focused; avoid unrelated refactors.

## Docs Rules

- Update `docs/specs/` for implemented behavior.
- Use `docs/guides/` for repeatable extension instructions.
- Use `docs/tasks/` only for planned or deferred work.
- Move completed task plans to `docs/archive/implemented-tasks/` when useful.
- Update the root `README.md` for user-facing behavior.

Useful guides:

- [Extending providers and channels](docs/guides/extending-providers.md)
- [Extending notification channels](docs/guides/extending-notification-channels.md)
- [Extending agent types](docs/guides/extending-agents.md)

## Pull Requests

Pull requests should include:

- a concise description of the behavior change
- tests for non-trivial behavior changes
- docs updates for user-facing behavior
- notes about any new credentials, network calls, or local side effects

Release publishing is maintainer-only. Official releases are signed and require private release secrets that are not available to contributors or forks.
