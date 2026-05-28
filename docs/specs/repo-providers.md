# Repository providers (implemented)

Registry: `src/repositories/registry.ts`  
Git isolation: `src/repositories/worktree-manager.ts`  
Interface: `RepoProviderDefinition` in `src/repositories/types.ts`

## Supported providers

| Provider | `name` format | PR API | Labels on PR |
|----------|---------------|--------|--------------|
| `github` | `owner/repo` | Octokit | Yes — `autohealer`, `ai-fix` (auto-created) |
| `bitbucket` | `workspace/repo_slug` | REST 2.0 | No label helper yet |

## Git authentication

Temporary HTTP headers (never stored in remote URLs):

| Provider | Header format |
|----------|---------------|
| GitHub | `x-access-token:<token>` |
| Bitbucket app password | `<username>:<token>` |
| Bitbucket access token | `x-token-auth:<token>` |

Implementation: `src/repositories/git-auth.ts` — `buildGitAuthArgs()`, `toRepoGitAuth()`.

Errors redact encoded/raw token values before display.

## Bare clone cache

Path: `~/.autohealer/repos/<provider>-<owner>-<repo>.git`

- `ensureRepository()` clones bare if missing, fetches `origin/<baseBranch>`.
- Worktrees created under `~/.autohealer/workspaces/`.

## Worktree naming

```
Branch: autohealer/<workflow>/<sanitized-issue-id>/<agent>-<instance>
Path:   workspaces/<workflow>/<issue-id>/<agent>-<instance>/
```

Idempotent recreation: removes stale branches/worktrees before recreate.

## Base branch resolution

Order (`resolve-base-branch.ts`):

1. `repo.branch` from config
2. GitHub/Bitbucket API default branch
3. Fallback `"main"`

## Commit and push

`commitAndPush()`:

1. Unstage `.autohealer` explicitly
2. Commit all other changes
3. Push with `--force-with-lease`
4. Existing remote branch: `--force-with-lease=refs/heads/<branch>:<remote-sha>` from `git ls-remote`

## Pull request creation

`PullRequestClient.createDraftPullRequest()`:

- **Draft** PRs only (v1 product rule)
- Title/body from `src/repositories/pr-body.ts` — includes issue link, agent, validation, review summary
- GitHub: `ensurePullRequestLabels()` adds/creates `autohealer` + `ai-fix` labels

Bitbucket client: `src/repositories/bitbucket/bitbucket-client.ts` — draft PR via REST.

## Credentials

Resolved via `requireRepoCredentials()`:

- GitHub: `repo.token` or `defaults.github_token`
- Bitbucket: `repo.token` or `defaults.bitbucket_token`; username from repo or defaults (optional for access tokens)

Missing credentials throw `MissingRepoCredentialError` with `repoCredentialEnvHint()`.

## Doctor checks

Each `RepoProviderDefinition.doctorCheck()` validates token can reach API for configured repo.

## Clean command integration

`WorktreeManager.cleanWorkspaces()`:

- Parses `git worktree list` on bare repos
- Removes matching workspaces + local `autohealer/*` branches
- `--repos` deletes bare caches (re-cloned on next run)

Filters: optional `workflowName`, `issueId`, `--dry-run`.

## Adding a new repo provider

1. Add to `repoProviderSchema` and `RepoProvider` type.
2. Implement `definition.ts` with credential resolution, PR client, doctor check.
3. Register in `repositories/registry.ts`.
4. Extend `repository.ts` clone URL builder and `git-auth.ts` if needed.
5. Tests + docs.
