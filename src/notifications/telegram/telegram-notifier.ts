import { formatTelegramMessage } from "../format-telegram-message.js";
import type { NotificationMessage } from "../notification-message.js";

export type TelegramNotifierOptions = {
  botToken: string;
  chatId: string;
  fetch?: typeof fetch;
};

export class TelegramNotifier {
  private readonly botToken: string;
  private readonly chatId: string;
  private readonly fetch: typeof fetch;

  constructor(options: TelegramNotifierOptions) {
    this.botToken = options.botToken;
    this.chatId = options.chatId;
    this.fetch = options.fetch ?? fetch;
  }

  async send(message: NotificationMessage): Promise<void> {
    const response = await this.fetch(
      `https://api.telegram.org/bot${this.botToken}/sendMessage`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          chat_id: this.chatId,
          text: formatTelegramMessage(message),
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
    );

    if (!response.ok) {
      throw new Error(await telegramErrorMessage(response));
    }
  }
}

async function telegramErrorMessage(response: Response): Promise<string> {
  let detail = `Telegram notification failed with HTTP ${response.status}.`;

  try {
    const body = (await response.json()) as { description?: unknown };

    if (typeof body.description === "string" && body.description.length > 0) {
      detail = `Telegram notification failed: ${body.description}`;
    }
  } catch {
    // Keep the generic HTTP message.
  }

  return detail;
}
