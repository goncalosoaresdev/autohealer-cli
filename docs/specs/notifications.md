# Notifications (implemented)

Registry: `src/notifications/registry.ts`  
Channels: `src/notifications/channels/discord.ts`, `telegram.ts`

## Configuration

At least **one** channel required per workflow:

```yaml
notify:
  discord:
    webhook_url: ${DISCORD_WEBHOOK_URL}
  telegram:
    bot_token: ${TELEGRAM_BOT_TOKEN}
    chat_id: ${TELEGRAM_CHAT_ID}
```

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

## Issue provider follow-up (separate from webhooks)

Jira/GitHub/Discord can also post **on-platform** updates (comments/thread replies). That is `IssueRunFollowUp`, not the notification registry — but triggered from the same run notifier hooks.

## Adding a notification channel

1. Define config schema branch in `schema.ts` (`notifySchema` refine if needed).
2. Create `src/notifications/channels/<name>.ts` implementing `NotificationChannelDefinition`:
   - `readConfig(notify)`
   - `create(config)` → `Notifier` with `send(message)`
   - `collectRunSecrets?(config)`
3. Register in `NOTIFICATION_CHANNELS` array.
4. Add env vars to init templates + README.
5. Tests in `tests/notifications/`.

## Message types

`NotificationMessage` in `notification-message.ts` — structured fields converted to Discord embeds / Telegram HTML in format helpers.
