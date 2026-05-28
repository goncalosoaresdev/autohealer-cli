import type { WorkflowConfig } from "../config/schema.js";
import { discordNotificationChannel } from "./channels/discord.js";
import { teamsNotificationChannel } from "./channels/teams.js";
import { telegramNotificationChannel } from "./channels/telegram.js";
import type { NotificationMessage } from "./notification-message.js";
import type { NotificationChannelDefinition, Notifier } from "./types.js";

const NOTIFICATION_CHANNELS: NotificationChannelDefinition<unknown>[] = [
  discordNotificationChannel,
  teamsNotificationChannel,
  telegramNotificationChannel,
];

export function createWorkflowNotifiers(notify: WorkflowConfig["notify"]): Notifier[] {
  const notifiers: Notifier[] = [];

  for (const channel of NOTIFICATION_CHANNELS) {
    const config = channel.readConfig(notify);

    if (config) {
      notifiers.push(channel.create(config));
    }
  }

  return notifiers;
}

export function collectNotificationRunSecrets(notify: WorkflowConfig["notify"]): string[] {
  const secrets: string[] = [];

  for (const channel of NOTIFICATION_CHANNELS) {
    const config = channel.readConfig(notify);

    if (config) {
      secrets.push(...(channel.collectRunSecrets?.(config) ?? []));
    }
  }

  return secrets;
}

export async function sendWorkflowNotification(
  notifiers: Notifier[],
  send: (operation: () => Promise<void>) => Promise<void>,
  message: NotificationMessage,
): Promise<void> {
  for (const notifier of notifiers) {
    await send(() => notifier.send(message));
  }
}

export function listNotificationChannelDefinitions(): NotificationChannelDefinition<unknown>[] {
  return NOTIFICATION_CHANNELS;
}
