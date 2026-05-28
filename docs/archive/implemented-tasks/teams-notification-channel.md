# Archived task: Microsoft Teams notification channel

**Status:** Implemented — see [../../specs/notifications.md](../../specs/notifications.md) and [../../specs/config-schema.md](../../specs/config-schema.md)
**Guide:** [../../guides/extending-notification-channels.md](../../guides/extending-notification-channels.md)

This file is a historical implementation plan. Current behavior lives in the specs linked above.

---

# Task: Microsoft Teams notification channel

**Depends on:** [../../specs/notifications.md](../../specs/notifications.md), [../../guides/extending-notification-channels.md](../../guides/extending-notification-channels.md)

Add **Microsoft Teams** as a workflow notification channel so operators can receive Autohealer run events (started, failed, draft PR created, and future PR follow-up pings) in a Teams channel — same registry pattern as Discord and Telegram.

---

## Goal

Configure Teams alongside existing channels:

```yaml
workflows:
  backend:
    notify:
      teams:
        webhook_url: ${TEAMS_WEBHOOK_URL}
```

All existing notification events fan out to Teams when configured. Delivery remains best-effort with secrets redacted.

---

## Operator setup

1. Teams channel → **Incoming Webhook** or **Workflow** (“Post when a webhook request is received”)
2. Copy webhook URL → `TEAMS_WEBHOOK_URL`

---

## Shipped implementation

| File | Purpose |
|------|---------|
| `src/notifications/format-teams-message.ts` | Adaptive Card 1.4 formatter |
| `src/notifications/teams/teams-notifier.ts` | Webhook POST transport |
| `src/notifications/channels/teams.ts` | Channel definition |
| `src/notifications/registry.ts` | Registry entry |
| `src/config/schema.ts` | `notify.teams.webhook_url` |

Tests: `tests/notifications/format-teams-message.test.ts`, `teams-notifier.test.ts`, plus schema/registry updates.
