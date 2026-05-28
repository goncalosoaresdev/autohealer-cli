# Active bug investigations

No active bug investigations at playbook creation time (2026-05-27).

## How to use this folder

When debugging a production or CI issue:

1. Create `docs/fixes/<short-slug>.md`.
2. Include: symptoms, reproduction, hypothesis, experiments, root cause, fix PR link.
3. Move resolved notes to `docs/archive/` or delete after fix ships and specs are updated.

## Recently fixed (see release notes)

| Version | Fix |
|---------|-----|
| v0.1.10 | Linux EXDEV cross-filesystem update install fallback |
| v0.1.9+ | Install wrapper path, release symlinks (see `docs/releases/`) |

For historical fix context, see [../archive/git-history.md](../archive/git-history.md).
