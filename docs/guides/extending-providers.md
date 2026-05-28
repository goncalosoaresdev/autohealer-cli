# Extending providers and channels

Step-by-step guide for AI implementers adding integrations. This is not a backlog task; use it when extending the implemented provider, repository, notification, or agent registries.

## New issue provider

### 1. Types and schema

```typescript
// src/core/issue.ts
export type IssueProvider = "sentry" | "discord" | "jira" | "github" | "<new>";
```

Add Zod branch to discriminated union in `src/config/schema.ts`:

```typescript
const newIssueSchema = z.object({
  provider: z.literal("<new>"),
  // provider-specific fields
  watch: issueWatchBaseSchema.extend({ ... }).optional(),
});
```

### 2. Implementation folder

```
src/providers/<name>/
├── definition.ts      # IssueProviderDefinition export
├── <name>-provider.ts # IssueProviderClient
├── reference.ts       # parseReference helpers
└── issue-follow-up.ts # optional IssueRunFollowUp
```

### 3. Definition checklist

Implement all required `IssueProviderDefinition` fields:

- `id`, `timerLabel`, `supportsWatchQuery`
- `parseReference`, `resolveCredential`, `missingCredentialMessage`
- `createClient`, `resolveWatchOptions`, `watchStatusMessage`
- Optional: `validateFetchedIssue`, `doctorCheck`, `collectRunSecrets`, `createRunFollowUp`

### 4. Register

```typescript
// src/providers/registry.ts
import { newIssueProviderDefinition } from "./<name>/definition.js";

const ISSUE_PROVIDER_DEFINITIONS = {
  // ...
  <new>: newIssueProviderDefinition,
};
```

### 5. Tests

- `tests/providers/<name>/definition.test.ts`
- `tests/providers/<name>/<name>-provider.test.ts`
- Reference parsing edge cases
- Watch query building if applicable

### 6. Docs and config

- Block in `autohealer.example.yml`
- README issue provider table
- `docs/specs/issue-providers.md`
- Public `ui/` docs if user-facing

### 7. Issue reference rule

Each provider owns its own ID format — do not add global parsers in `run.ts`.

---

## New repo provider

### 1. Schema

Add to `repoSchema` discriminated union in `schema.ts`.

### 2. Folder

```
src/repositories/<name>/
├── definition.ts
├── <name>-client.ts   # PullRequestClient
└── api-auth.ts        # if needed
```

### 3. RepoProviderDefinition

- `resolveCredential`, `missingCredentialMessage`, `collectRunSecrets`
- `createPullRequestClient()` → draft PR
- `doctorCheck`
- Extend `repository.ts` for clone URL + cache naming
- Extend `git-auth.ts` for push auth headers

### 4. Register in `src/repositories/registry.ts`

---

## New notification channel

### 1. Schema

Extend `notifySchema` in `schema.ts` (keep refine: at least one channel).

### 2. Channel module

```typescript
// src/notifications/channels/slack.ts
export const slackNotificationChannel: NotificationChannelDefinition<SlackConfig> = {
  id: "slack",
  readConfig(notify) { ... },
  create(config) { return { send: async (msg) => { ... } }; },
  collectRunSecrets(config) { ... },
};
```

### 3. Register in `src/notifications/registry.ts`

### 4. Init template env vars in `src/init/global-env.ts`

---

## New agent type

See [extending-agents.md](./extending-agents.md).

---

## Verification before PR

```bash
npm run typecheck
npm test
npm run build
autohealer config validate   # with example config snippet
```

Update playbook: add implemented behavior to `docs/specs/` and keep any deferred follow-ups in `docs/tasks/roadmap.md`.
