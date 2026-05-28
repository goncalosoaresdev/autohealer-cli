import { DiscordNotifier } from "../discord/discord-notifier.js";
import type { NotificationChannelDefinition } from "../types.js";

type DiscordNotifyConfig = {
  webhook_url: string;
};

export const discordNotificationChannel: NotificationChannelDefinition<DiscordNotifyConfig> = {
  id: "discord",

  readConfig(notify) {
    return notify.discord;
  },

  create(config) {
    return new DiscordNotifier({
      webhookUrl: config.webhook_url,
    });
  },

  collectRunSecrets(config) {
    const secrets = [config.webhook_url];

    try {
      const url = new URL(config.webhook_url);
      const token = url.pathname.split("/").filter(Boolean).at(-1);

      if (token) {
        secrets.push(token);
      }
    } catch {
      // Keep only the full webhook URL in the secrets list.
    }

    return secrets;
  },
};
