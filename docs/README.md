# Autohealer CLI — AI Playbook

This directory is the **source of truth for AI agents** implementing or extending the Autohealer CLI. User-facing docs live in `README.md` and the sibling `ui/` web app; this playbook focuses on behavior, architecture, and extension points.

## How to use this playbook

| Question | Start here |
|----------|------------|
| What does the product do end-to-end? | [specs/overview.md](./specs/overview.md) |
| Where does code live and how modules connect? | [specs/architecture.md](./specs/architecture.md) |
| How do I add a command or change the run pipeline? | [specs/run-pipeline.md](./specs/run-pipeline.md) |
| How do I add an issue provider? | [specs/issue-providers.md](./specs/issue-providers.md) + [guides/extending-providers.md](./guides/extending-providers.md) |
| How do I add an AI agent type? | [specs/agents-and-review.md](./specs/agents-and-review.md) + [guides/extending-agents.md](./guides/extending-agents.md) |
| How do I add a repo provider? | [specs/repo-providers.md](./specs/repo-providers.md) + [guides/extending-providers.md](./guides/extending-providers.md) |
| How do I add a notification channel? | [specs/notifications.md](./specs/notifications.md) + [guides/extending-notification-channels.md](./guides/extending-notification-channels.md) |
| What is configurable and validated? | [specs/config-schema.md](./specs/config-schema.md) |
| What are the non-negotiable product rules? | [decisions/](./decisions/) |
| What is planned but not built? | [tasks/roadmap.md](./tasks/roadmap.md) |
| How do we prepare the repo for open source? | [tasks/open-source-readiness.md](./tasks/open-source-readiness.md) |
| How could Autohealer babysit pull requests? | [tasks/pr-babysitting.md](./tasks/pr-babysitting.md) |
| How does `runs list` work? | [specs/cli-commands.md](./specs/cli-commands.md#runs-list) + [specs/state-watch-clean.md](./specs/state-watch-clean.md#listing-runs) |
| Optional login / local vs cloud session? | [specs/auth-and-entitlements.md](./specs/auth-and-entitlements.md) |
| What shipped when? | [archive/git-history.md](./archive/git-history.md) |
| How do I review changes and cut a release? | [review.md](./review.md) → [patch.md](./patch.md) |
| How do I create or reorganize a playbook? | [templates/README.md](./templates/README.md) |

## Directory layout (placement rules)

| Path | Purpose |
|------|---------|
| `docs/specs/` | **Implemented behavior** — how the CLI works today |
| `docs/guides/` | **Implementation guides** — repeatable steps for extending shipped systems |
| `docs/tasks/` | **Planned or deferred work** — not yet implemented |
| `docs/fixes/` | **Active bug investigations** — open debugging notes |
| `docs/decisions/` | **Accepted product/architecture direction** |
| `docs/archive/` | **Historical notes** — derived from git history, legacy docs, and completed task plans |
| `docs/templates/` | **Playbook templates** — use when creating or reorganizing playbooks |

Other docs in `docs/` (distribution, auth API, releases) remain operational references and are linked from specs where relevant.

## Quick reference

- **Version:** `0.1.15` (see `package.json`)
- **Runtime:** Node.js 20+, TypeScript, ESM
- **Entry:** `src/cli.ts` → Commander commands
- **Config:** `autohealer.yml` (local, gitignored), schema in `src/config/schema.ts`
- **Work dir:** `~/.autohealer/` (repos, workspaces, `state.db`, credentials)
- **Core loop:** issue fetch → worktrees → builders → validation → review → PR → notify
