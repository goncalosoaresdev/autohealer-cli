import { TeamsNotifier } from "../teams/teams-notifier.js";
import type { NotificationChannelDefinition } from "../types.js";

type TeamsNotifyConfig = {
  webhook_url: string;
};

export const teamsNotificationChannel: NotificationChannelDefinition<TeamsNotifyConfig> = {
  id: "teams",

  readConfig(notify) {
    return notify.teams;
  },

  create(config) {
    return new TeamsNotifier({
      webhookUrl: config.webhook_url,
    });
  },

  collectRunSecrets(config) {
    const secrets = [config.webhook_url];

    try {
      const url = new URL(config.webhook_url);
      const segments = url.pathname.split("/").filter(Boolean);
      const token = segments.at(-1);

      if (token) {
        secrets.push(token);
      }
    } catch {
      // Keep only the full webhook URL in the secrets list.
    }

    return secrets;
  },
};
