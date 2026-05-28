# <Project Name> — AI Playbook

This directory is the source of truth for AI agents implementing or extending `<project>`. User-facing docs live in `<public-doc-location>`; this playbook focuses on behavior, architecture, and extension points.

## How to use this playbook

| Question | Start here |
|----------|------------|
| What does the product do end-to-end? | `specs/overview.md` |
| Where does code live and how modules connect? | `specs/architecture.md` |
| How do I add or change the main workflow? | `specs/<workflow>.md` |
| How do I extend an implemented system? | `guides/<extension-guide>.md` |
| What is planned but not built? | `tasks/roadmap.md` |
| What are the non-negotiable product rules? | `decisions/` |
| What shipped when? | `archive/` |

## Directory layout

| Path | Purpose |
|------|---------|
| `docs/specs/` | Implemented behavior — how the system works today |
| `docs/guides/` | Implementation guides — repeatable steps for extending shipped systems |
| `docs/tasks/` | Planned or deferred work — not yet implemented |
| `docs/fixes/` | Active bug investigations — open debugging notes |
| `docs/decisions/` | Accepted product/architecture direction |
| `docs/archive/` | Historical notes, legacy docs, and completed task plans |
| `docs/templates/` | Templates for creating and maintaining the playbook |

## Quick reference

- **Version:** `<version>` (see `<source-of-truth>`)
- **Runtime:** `<runtime>`
- **Entry:** `<entrypoint>`
- **Config:** `<config-location>`
- **State/data:** `<state-location>`
- **Core loop:** `<step> -> <step> -> <step>`

## Maintenance rules

- Read the code before writing or moving playbook pages.
- Specs describe shipped behavior, not hoped-for behavior.
- Tasks describe planned or deferred work, not completed features.
- Guides describe how to extend existing systems.
- Archive completed task plans when the history is useful.
- Update cross-links whenever files move.
