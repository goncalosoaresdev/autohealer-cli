# Extending notification channels

Step-by-step guide for AI implementers adding a new workflow notification channel (Discord, Telegram, Slack, email, etc.). This is not a backlog task; use it when extending the implemented notification registry.

For on-platform issue updates (Jira comments, GitHub issue comments, Discord thread replies), see **Issue provider follow-up** below — that is a separate system from webhook-style notifications.

## Before you start

- Read [../specs/notifications.md](../specs/notifications.md).
- Inspect `src/notifications/registry.ts` and the closest existing channel (`channels/discord.ts`, `channels/telegram.ts`).
- Confirm the new integration is **outbound notification** (webhook, bot API, email SMTP), not issue-provider comment threading.
- Plan how secrets enter config (`${ENV_VAR}` in YAML) and which values must be redacted from logs.

## Architecture

```
workflow.notify (YAML)
       │
       ▼
createWorkflowNotifiers()  ──►  Notifier[]  (one per configured channel)
       │
       ▼
sendWorkflowNotification(notifiers, send, NotificationMessage)
       │
       ├──► DiscordNotifier.send()
       ├──► TelegramNotifier.send()
       └──► <New>Notifier.send()
```

| Piece | File | Role |
|-------|------|------|
| Registry | `src/notifications/registry.ts` | Reads config, builds notifier list, fans out sends |
| Channel adapter | `src/notifications/channels/<name>.ts` | Maps YAML block → `Notifier` |
| Transport | `src/notifications/<name>/<name>-notifier.ts` | HTTP/API call |
| Message contract | `src/notifications/notification-message.ts` | Channel-neutral `{ title, description?, fields? }` |
| Event copy | `src/notifications/messages.ts` | Builders for run started, PR created, run failed, etc. |
| Config schema | `src/config/schema.ts` | `notifySchema` Zod branch |

**Delivery semantics (do not change without ADR):**

- Best-effort — notification failure logs via `failure()` but does not fail the run.
- All configured channels receive every event.
- Secrets redacted using `collectNotificationRunSecrets()`.

## Message contract

All channels implement the same input:

```typescript
export type NotificationMessage = {
  title: string;
  description?: string;
  fields?: Array<{ name: string; value: string }>;
};
```

Channel-specific formatting belongs in the notifier or a `format-<channel>-message.ts` helper (see Telegram). Do **not** pass provider-specific payloads through the registry.

When adding a **new event** (e.g. PR follow-up ping from [../tasks/pr-babysitting.md](../tasks/pr-babysitting.md)):

1. Add a typed input + builder in `src/notifications/messages.ts`.
2. Call `sendWorkflowNotification()` from the command/service that triggers the event.
3. Reuse `commonFields()` or add PR-specific fields — keep values short; `messages.ts` truncates for Discord limits.

## Step-by-step: add a channel (Slack example)

Use this checklist for any new channel; replace `slack` with your channel id.

### 1. Extend types

```typescript
// src/notifications/types.ts
export type NotificationChannelId = "discord" | "telegram" | "slack";
```

### 2. Add config schema

```typescript
// src/config/schema.ts
const slackNotifySchema = z.object({
  webhook_url: z.string().min(1),
});

const notifySchema = z
  .object({
    discord: discordNotifySchema.optional(),
    telegram: telegramNotifySchema.optional(),
    slack: slackNotifySchema.optional(),
  })
  .refine((value) => Boolean(value.discord || value.telegram || value.slack), {
    message: "At least one notifier must be configured (discord, telegram, and/or slack).",
  });
```

Every new optional channel must be included in the `.refine()` predicate so workflows still require at least one notifier.

### 3. Implement transport

```typescript
// src/notifications/slack/slack-notifier.ts
import type { NotificationMessage } from "../notification-message.js";

export type SlackNotifierOptions = {
  webhookUrl: string;
  fetch?: typeof fetch;
};

export class SlackNotifier {
  constructor(private readonly options: SlackNotifierOptions) {}

  async send(message: NotificationMessage): Promise<void> {
    const response = await (this.options.fetch ?? fetch)(this.options.webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: message.title,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `*${message.title}*` },
          },
          ...(message.description
            ? [{ type: "section", text: { type: "mrkdwn", text: message.description } }]
            : []),
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Slack notification failed with HTTP ${response.status}.`);
    }
  }
}
```

Prefer injectable `fetch` in constructor options — existing tests mock HTTP this way.

If the API needs HTML/Markdown escaping or length limits, add `format-slack-message.ts` beside the notifier (mirror `format-telegram-message.ts`).

### 4. Add channel definition

```typescript
// src/notifications/channels/slack.ts
import { SlackNotifier } from "../slack/slack-notifier.js";
import type { NotificationChannelDefinition } from "../types.js";

type SlackNotifyConfig = {
  webhook_url: string;
};

export const slackNotificationChannel: NotificationChannelDefinition<SlackNotifyConfig> = {
  id: "slack",

  readConfig(notify) {
    return notify.slack;
  },

  create(config) {
    return new SlackNotifier({ webhookUrl: config.webhook_url });
  },

  collectRunSecrets(config) {
    return [config.webhook_url];
  },
};
```

**`readConfig`** returns `undefined` when the channel is not configured — the registry skips it.

**`collectRunSecrets`** must list every credential fragment that could appear in logs or agent output (tokens, webhook paths, API keys).

### 5. Register

```typescript
// src/notifications/registry.ts
import { slackNotificationChannel } from "./channels/slack.js";

const NOTIFICATION_CHANNELS: NotificationChannelDefinition<unknown>[] = [
  discordNotificationChannel,
  telegramNotificationChannel,
  slackNotificationChannel,
];
```

Order does not affect behavior; keep alphabetical or grouped by similarity.

Update `tests/providers/registry.test.ts` (or add `tests/notifications/registry.test.ts`) so `listNotificationChannelDefinitions()` includes the new id.

### 6. Init and example config

| File | Change |
|------|--------|
| `src/init/templates.ts` | Commented `# SLACK_WEBHOOK_URL=` in global `.env` template |
| `autohealer.example.yml` | Optional `slack:` block under `notify` |
| `README.md` | Notification channel table |

Example YAML:

```yaml
notify:
  slack:
    webhook_url: ${SLACK_WEBHOOK_URL}
  discord:
    webhook_url: ${DISCORD_WEBHOOK_URL}
```

### 7. Tests

Minimum coverage:

| File | Cases |
|------|-------|
| `tests/notifications/slack-notifier.test.ts` | Successful POST body; HTTP error throws |
| `tests/notifications/format-slack-message.test.ts` | Escaping/truncation if formatter exists |
| `tests/config/schema.test.ts` | Valid config with slack only; refine still passes |
| Registry test | `createWorkflowNotifiers` includes slack when configured |

Mock `fetch`; do not call real APIs in unit tests.

### 8. Update specs and public docs

- [../specs/notifications.md](../specs/notifications.md) — channel list, config shape, delivery notes
- [../specs/config-schema.md](../specs/config-schema.md) — `notify` block
- Public `ui/app/docs/` if user-facing docs list channels

## Adding a new notification event

Channels are event-agnostic. New product events touch message builders and call sites, not every channel.

### 1. Message builder

```typescript
// src/notifications/messages.ts
export type UnmergedPingNotificationInput = {
  workflowName: string;
  repoName: string;
  pullRequestUrl: string;
  openHours: number;
};

export function unmergedPingMessage(input: UnmergedPingNotificationInput): NotificationMessage {
  return {
    title: "Autohealer unmerged PR ping",
    description: `Pull request open for ${input.openHours} hours without merge.`,
    fields: [
      { name: "Workflow", value: input.workflowName },
      { name: "Repository", value: input.repoName },
      { name: "Pull request", value: input.pullRequestUrl },
    ],
  };
}
```

Keep titles stable — operators filter alerts on them.

### 2. Send from pipeline

```typescript
await sendWorkflowNotification(
  workflowNotifiers,
  sendNotification,
  unmergedPingMessage({ workflowName, repoName, pullRequestUrl, openHours }),
);
```

Use the same `sendSideEffect` / best-effort wrapper as `finalize-run.ts` and `run-notifications.ts`.

### 3. Dry-run visibility

If the event is user-visible in `--dry-run`, add a line in `src/commands/run-dry-run-plan.ts` via `listNotificationChannelDefinitions()` — do not hardcode channel names.

### 4. Tests

Add cases to `tests/notifications/messages.test.ts` for the new builder (field names, truncation edge cases).

## Issue provider follow-up (not a notification channel)

Jira comments, GitHub issue comments, and Discord thread replies use `IssueRunFollowUp` in `src/providers/types.ts`, wired from `createRunNotifier()` in `src/commands/run-notifications.ts`.

| | Notification channel | Issue follow-up |
|--|---------------------|-----------------|
| Config | `workflow.notify` | Issue provider config (`issue_comments`, `thread_replies`) |
| Registry | `NOTIFICATION_CHANNELS` | Per issue provider `createRunFollowUp()` |
| Use when | Webhook/chat alerts for any workflow event | Reply on the issue/thread where the run started |

PR follow-up **ping comments** on the pull request use the **repo provider** API (`postUnmergedPingComment`), not the notification registry — but the same run should also call `sendWorkflowNotification()` so configured channels get the ping.

## Checklist before PR

```bash
npm run typecheck
npm test
npm run build
autohealer config validate   # with example snippet using the new channel
```

- [ ] `NotificationChannelId` includes new id
- [ ] `notifySchema` refine lists new optional channel
- [ ] Channel registered in `NOTIFICATION_CHANNELS`
- [ ] `collectRunSecrets` covers all credential material
- [ ] Notifier throws clear errors on non-2xx responses
- [ ] Specs and example config updated
- [ ] Registry test lists new channel id

## Related

- [../specs/notifications.md](../specs/notifications.md) — implemented behavior
- [extending-providers.md](./extending-providers.md) — issue and repo providers (follow-up vs webhooks)
- [../tasks/roadmap.md](../tasks/roadmap.md) — deferred channels (email, etc.)
- [../archive/implemented-tasks/teams-notification-channel.md](../archive/implemented-tasks/teams-notification-channel.md) — Teams channel (shipped)
- [../tasks/pr-babysitting.md](../tasks/pr-babysitting.md) — upcoming PR ping event + PR comment
