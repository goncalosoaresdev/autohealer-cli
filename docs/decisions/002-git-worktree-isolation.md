# ADR-002: Git worktree isolation

**Status:** Accepted

## Decision

Use **cached bare clones** + **per-agent worktrees** for every run instead of copying repos or single-workspace mutation.

## Layout

- Bare clone: `~/.autohealer/repos/<provider>-<owner>-<repo>.git`
- Worktree: `~/.autohealer/workspaces/<workflow>/<issue>/<agent>-<instance>/`
- Branch prefix: `autohealer/...`

## Rationale

- Fast parallel builders (race mode).
- Clean isolation between issues and agent instances.
- Failed workspaces preserved for debugging until `clean`.

## Constraints

- One worktree per builder instance; reviewers reuse the **selected** builder worktree.
- `.autohealer/` metadata excluded from commits.

## References

- `src/repositories/worktree-manager.ts`
- [../specs/repo-providers.md](../specs/repo-providers.md)
