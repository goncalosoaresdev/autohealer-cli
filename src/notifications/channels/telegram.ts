import { TelegramNotifier } from "../telegram/telegram-notifier.js";
import type { NotificationChannelDefinition } from "../types.js";

type TelegramNotifyConfig = {
  bot_token: string;
  chat_id: string;
};

export const telegramNotificationChannel: NotificationChannelDefinition<TelegramNotifyConfig> = {
  id: "telegram",

  readConfig(notify) {
    return notify.telegram;
  },

  create(config) {
    return new TelegramNotifier({
      botToken: config.bot_token,
      chatId: config.chat_id,
    });
  },

  collectRunSecrets(config) {
    return [config.bot_token];
  },
};
