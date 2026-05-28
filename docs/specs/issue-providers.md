# Issue providers (implemented)

Registry: `src/providers/registry.ts`  
Facade: `src/providers/issue-service.ts`  
Interface: `IssueProviderDefinition` in `src/providers/types.ts`

## Normalized Issue model

```typescript
type Issue = {
  id: string;
  provider: "sentry" | "discord" | "jira" | "github";
  title: string;
  url?: string;
  level?: string;
  culprit?: string;
  status?: string;
  project?: string;
  stacktrace?: string;
  metadata: Record<string, unknown>;  // provider-specific
};
```

## Provider comparison

| Provider | Issue ID | Manual run gate | Watch filter | `--query` support |
|----------|----------|-----------------|--------------|-------------------|
| `sentry` | Numeric id or URL | None | Sentry search query | Yes |
| `discord` | Thread URL or id | `run_tag` on thread | Forum tag | No |
| `jira` | Issue key (`PROJ-42`) | `run_label` | JQL | Yes |
| `github` | Issue number | `run_label` | Scoped search + qualifiers | Yes |

## IssueProviderDefinition interface

Each provider implements:

| Method | Purpose |
|--------|---------|
| `parseReference(issue, reference)` | Normalize CLI `--issue` input to canonical id |
| `resolveCredential(issue, defaults)` | Token/email for API |
| `createClient(issue, credential, ctx)` | Returns `IssueProviderClient` |
| `resolveWatchOptions(issue, cliOverrides)` | Merge config + CLI flags |
| `watchStatusMessage(issue, opts)` | Log line for watch poll |
| `validateFetchedIssue?` | Run label/tag enforcement |
| `doctorCheck?` | Connectivity test for `doctor` |
| `collectRunSecrets?` | Redaction list |
| `createRunFollowUp?` | Comments/thread replies on run events |

`IssueProviderClient`:

- `fetchIssue(id)` → `Issue`
- `listWatchCandidates({ limit, query? })` → `{ id, title, url? }[]`
- `sendThreadMessage?` — Discord only

## Sentry (`src/providers/sentry/`)

- Fetches `/api/0/organizations/{org}/issues/{id}/`
- Best-effort latest event for stacktrace
- Watch: organization issue search with configured query
- Reference: numeric id or URL containing `/issues/<id>/`

## Discord forum (`src/providers/discord/`)

- Requires bot token with `MESSAGE_CONTENT` intent
- Watch: active forum threads with `run_tag`
- Manual run: full thread URL or channel/thread ids
- `thread_replies: true` → bot posts run started/failed/PR in thread
- Requires Send Messages in Threads permission

## Jira Cloud (`src/providers/jira/`)

- Site: `https://{site}.atlassian.net`
- Auth: Basic (`email:api_token` base64)
- ADF helpers in `adf.ts` for comments
- Watch: `/rest/api/3/search/jql` with pagination (`nextPageToken`)
- Default JQL: project + run_label + non-done statuses
- Optional `stacktrace_field` for custom field content

## GitHub Issues (`src/providers/github-issues/`)

- Separate from `src/repositories/github/` (git/PR vs issue API)
- Uses Octokit / Search API for watch
- Watch query always includes: `repo:owner/name is:issue is:open label:<run_label>`
- Extra qualifiers from `watch.query` or `--query`
- Rate limit: logs headers; fallback to `GET /repos/{owner}/{repo}/issues` filtered by label (no extra search qualifiers in fallback)
- Optional issue comments on run events

## Issue follow-up side effects

`IssueRunFollowUp` hooks:

- `onRunStarted(issue)`
- `onRunFailed(issue, notice, secrets)`
- `onPullRequestCreated(issue, pullRequestUrl)`

Implemented for Jira (ADF comments), GitHub Issues, Discord (thread messages). Sentry has no follow-up.

## Adding a new issue provider

See [../guides/extending-providers.md](../guides/extending-providers.md).

Steps summary:

1. Add provider literal to `IssueProvider` in `core/issue.ts`.
2. Add Zod branch to `issueSchema` discriminated union in `schema.ts`.
3. Create `src/providers/<name>/definition.ts` + client implementation.
4. Register in `registry.ts`.
5. Add doctor check, tests, example YAML block, README section.
