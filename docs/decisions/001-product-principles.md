# ADR-001: Product principles (v1)

**Status:** Accepted  
**Applies to:** All features

## Decisions

1. **Lightweight local CLI** — orchestrates; does not embed AI models or agent runtimes.
2. **User-installed agent CLIs** — Codex, Claude, Cursor, OpenCode, Gemini must exist on PATH; Autohealer never installs them.
3. **Draft PRs only** — no auto-merge in v1.
4. **No direct pushes to default branch** — always feature branches from worktrees.
5. **Workflow-first config** — one workflow = one issue source + one target repo.
6. **Explicit over magic** — behavior driven by YAML, not implicit repo detection.

## Rationale

Keeps operational surface small, avoids bundling heavy dependencies, and preserves human review before merge.

## Implications for AI implementers

- Do not add auto-merge, deploy, or production write paths without explicit new ADR.
- New automation should fit the workflow → agents → validate → review → PR pattern.

## References

- `docs/specs/overview.md`
- `README.md` — Security section
