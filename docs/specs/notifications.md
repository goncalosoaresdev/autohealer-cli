# Notifications (implemented)

Registry: `src/notifications/registry.ts`  
Channels: `src/notifications/channels/discord.ts`, `telegram.ts`, `teams.ts`

## Configuration

At least **one** channel required per workflow:

```yaml
notify:
  discord:
    webhook_url: ${DISCORD_WEBHOOK_URL}
  telegram:
    bot_token: ${TELEGRAM_BOT_TOKEN}
    chat_id: ${TELEGRAM_CHAT_ID}
  teams:
    webhook_url: ${TEAMS_WEBHOOK_URL}
```

Set up Teams via a channel **Incoming Webhook** or **Workflow** (“Post when a webhook request is received”). Copy the generated URL into `TEAMS_WEBHOOK_URL`.

## Notification events

| Event | Trigger | Message builder |
|-------|---------|-----------------|
| Run started | After issue claim + load | `run-notifications.ts` → `createRunNotifier` |
| Run failed | Builder/validation/review/uncaught error | `failure-notices.ts`, `messages.ts` |
| Draft PR created | After successful PR | `pullRequestCreatedMessage()` |

All configured channels receive each event (`sendWorkflowNotification` loops notifiers).

## Delivery semantics

- **Best-effort** — failures logged via `failure()` but do not abort core pipeline.
- Secrets redacted from payloads using `collectNotificationRunSecrets()`.
- Discord: incoming webhook POST.
- Telegram: Bot API via `src/notifications/telegram/telegram-notifier.ts`.
- Teams: incoming webhook / Workflow URL POST with Adaptive Card JSON via `src/notifications/teams/teams-notifier.ts`.

## Issue provider follow-up (separate from webhooks)

Jira/GitHub/Discord can also post **on-platform** updates (comments/thread replies). That is `IssueRunFollowUp`, not the notification registry — but triggered from the same run notifier hooks.

## Adding a notification channel

See [../guides/extending-notification-channels.md](../guides/extending-notification-channels.md) for the full step-by-step playbook.

Quick summary:

1. Define config schema branch in `schema.ts` (`notifySchema` refine if needed).
2. Create `src/notifications/channels/<name>.ts` implementing `NotificationChannelDefinition`.
3. Create transport in `src/notifications/<name>/<name>-notifier.ts`.
4. Register in `NOTIFICATION_CHANNELS` in `registry.ts`.
5. Add env vars to init templates + README.
6. Tests in `tests/notifications/`.

## Message types

`NotificationMessage` in `notification-message.ts` — structured fields converted to Discord embeds, Telegram HTML, or Teams Adaptive Cards in format helpers.
