import { formatTeamsMessage } from "../format-teams-message.js";
import type { NotificationMessage } from "../notification-message.js";

export type TeamsNotifierOptions = {
  webhookUrl: string;
  fetch?: typeof fetch;
};

export class TeamsNotifier {
  private readonly webhookUrl: string;
  private readonly fetch: typeof fetch;

  constructor(options: TeamsNotifierOptions) {
    this.webhookUrl = options.webhookUrl;
    this.fetch = options.fetch ?? fetch;
  }

  async send(message: NotificationMessage): Promise<void> {
    const response = await this.fetch(this.webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(formatTeamsMessage(message)),
    });

    if (!response.ok) {
      throw new Error(`Teams notification failed with HTTP ${response.status}.`);
    }
  }
}
