# Git implementation timeline

Derived from `git log --reverse` on branch `main` (34 commits, 2026-05-25 → 2026-05-26). Use `git show <hash>` for full diffs.

## Phase 1 — Core MVP (2026-05-25)

| Commit | Summary | Capability unlocked |
|--------|---------|---------------------|
| `aa3fffb` | feat(autohealer) | Initial CLI, config, Sentry, GitHub, agents, validation, review, PR pipeline |
| `841b118` | feat(timout,labels,cleanup) | Agent/validation timeouts, GitHub PR labels, post-success cleanup |
| `b1e812e` | feat(telegram) | Telegram notification channel |
| `f6fec64`, `b164a07` | feat(discord forum) | Discord forum issue provider + thread replies |
| `34c0de6` | feat(claude code) | Claude headless `--bare -p` integration |
| `558ec16` | feat(bitbucket) | Bitbucket repo provider |
| `ba196c4` | feat(jira) | Jira Cloud issue provider |
| `06addb9` | feat(github issues) | GitHub Issues as issue provider |

## Phase 2 — Refactor and auth (2026-05-25)

| Commit | Summary | Capability unlocked |
|--------|---------|---------------------|
| `d5475a2`, `24ad015` | feat(refactor&improvements) | Provider registry pattern, module split, issue-service facade |
| `3a0efb7` | feat(auth) | PKCE login, credentials, entitlements gating |

## Phase 3 — Release infrastructure (2026-05-25 → 2026-05-26)

| Commit | Summary | Capability unlocked |
|--------|---------|---------------------|
| `2dc3c83` … `2e94f48` | feat(actions) | GitHub Actions release workflow, artifacts |
| `0922f15` | feat(auto update) | `autohealer update`, version hint |
| `603fa56` | feat(env) | Global `~/.autohealer/.env`, load order |
| `312f62f`, `c51324d`, `939007c` | feat(bugs) | Bug fixes pre-1.0.1 |
| `c8a6b24` | 0.1.1 | First tagged release |

## Phase 4 — Production hardening (2026-05-26)

| Commit | Summary | Capability unlocked |
|--------|---------|---------------------|
| `5d55804` | feat(improvements) | Builder sequential strategy, concurrency cap, GitHub watch fallback |
| `641c31f` | Harden CLI release security | Signed releases, verification |
| `637843a` | Rotate release signing key | Key rotation |
| `9c540e4` | Fix release archive symlinks | Packaging fix |
| `0bf9422` | Fix install wrapper path | Install script fix |
| `c859db2` | Add release artifact smoke tests | CI smoke tests |
| `54172f7` | chore: prepare cli for production release | Production readiness |

## Phase 5 — Patch releases (2026-05-26)

| Tag | Notes file |
|-----|------------|
| v0.1.7 | `docs/releases/0.1.7.md` |
| v0.1.8 | `docs/releases/0.1.8.md` |
| v0.1.9 | `docs/releases/0.1.9.md` |
| v0.1.10 | Cross-filesystem update EXDEV fix |

## How to refresh this document

```bash
git log --oneline --reverse
git log --format='%h %s' --date=short
git show <commit> --stat
git diff --check   # whitespace errors when reviewing historical patches
```

After significant merges, append a row to the relevant phase table.
