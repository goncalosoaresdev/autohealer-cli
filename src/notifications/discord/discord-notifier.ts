import type { NotificationMessage } from "../notification-message.js";

export type DiscordNotifierOptions = {
  webhookUrl: string;
  fetch?: typeof fetch;
};

export class DiscordNotifier {
  private readonly webhookUrl: string;
  private readonly fetch: typeof fetch;

  constructor(options: DiscordNotifierOptions) {
    this.webhookUrl = options.webhookUrl;
    this.fetch = options.fetch ?? fetch;
  }

  async send(message: NotificationMessage): Promise<void> {
    const response = await this.fetch(this.webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        embeds: [
          {
            title: message.title,
            description: message.description,
            fields: message.fields,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Discord notification failed with HTTP ${response.status}.`);
    }
  }
}
