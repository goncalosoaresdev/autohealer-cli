# Roadmap — planned and deferred work

Items here are **not fully implemented** or **explicitly deferred**. Do not assume they exist when reading code.

## High priority candidates

| Item | Status | Notes |
|------|--------|-------|
| Configurable PR label names | Deferred | GitHub hardcodes `autohealer`, `ai-fix` in `github-labels.ts`; not in YAML schema |
| Open-source readiness | Planned | License, secret audit, public docs, release model, and community files — [open-source-readiness.md](./open-source-readiness.md) |
| Pull request follow-up via `run --pr` | Planned | Manually revise Autohealer PRs from review feedback or failed CI/CD; watch behavior undecided — [pr-babysitting.md](./pr-babysitting.md) |
| Bitbucket PR labels | Deferred | No label API integration for Bitbucket |
| Sentry release → checkout branch | Deferred | Enrich context only in v1; no silent branch switch |
| Public docs sync automation | Process | Manual sync to `../ui/app/docs/` when user-facing changes ship |

## Medium priority

| Item | Status | Notes |
|------|--------|-------|
| Additional issue providers | Extension point ready | GitLab Issues, Linear, PagerDuty, etc. — use registry pattern |
| Additional repo providers | Extension point ready | GitLab, Azure DevOps — need clone URL + PR API |
| Additional notification channels | Extension point ready | Slack, email — register in notifications registry |
| `entitlements.features` enforcement | Partial | API returns `features.watch`; CLI checks `active` only today |

## Low priority / nice-to-have

| Item | Status | Notes |
|------|--------|-------|
| Configurable reviewer quorum | Not started | Today: **all** reviewers must approve |
| Builder result scoring beyond diff size | Not started | Could use agent self-reported confidence |
| Workspace UI / TUI | Not started | CLI logs only |
| Bundled agent installation | **Rejected** | ADR-001 — user installs agents |

## Documentation debt

| Item | Action |
|------|--------|
| Sync playbook when shipping features | Update `docs/specs/` and move items off this roadmap |
| Completed roadmap history | Archived in [../archive/implemented-tasks/README.md](../archive/implemented-tasks/README.md) |
