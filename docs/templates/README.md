# Playbook templates

Use these templates when creating or reorganizing an AI playbook for this repo.

## Rule of thumb

- Put current shipped behavior in `docs/specs/`.
- Put repeatable extension instructions in `docs/guides/`.
- Put planned, deferred, or not-yet-built work in `docs/tasks/`.
- Put accepted product or architecture decisions in `docs/decisions/`.
- Put old notes, completed task plans, and historical inventories in `docs/archive/`.
- Put active debugging notes in `docs/fixes/`.

## Templates

- [Playbook index](./playbook-index.md)
- [Spec page](./spec-page.md)
- [Guide page](./guide-page.md)
- [Task page](./task-page.md)
- [Decision record](./decision-record.md)
- [Archive page](./archive-page.md)

## Creation checklist

1. Read the code first.
2. Classify every page by whether it describes implemented behavior, extension steps, future work, a decision, a fix, or history.
3. Link from the playbook index to specs and guides first.
4. Keep `docs/tasks/` free of implemented features.
5. Archive completed task plans instead of deleting useful history.
6. Verify local Markdown links after moving files.
