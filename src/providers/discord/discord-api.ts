type Fetch = typeof fetch;

export const DISCORD_API_BASE = "https://discord.com/api/v10";

export type DiscordApiClientOptions = {
  botToken: string;
  fetch?: Fetch;
};

export class DiscordApiClient {
  private readonly botToken: string;
  private readonly fetch: Fetch;

  constructor(options: DiscordApiClientOptions) {
    this.botToken = options.botToken;
    this.fetch = options.fetch ?? fetch;
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  async postJson<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetch(`${DISCORD_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bot ${this.botToken}`,
        ...init.headers,
      },
    });

    if (!response.ok) {
      throw new Error(await discordErrorMessage(response));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();

    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }
}

export async function discordErrorMessage(response: Response): Promise<string> {
  let detail = `Discord API request failed with HTTP ${response.status}.`;

  try {
    const body = (await response.json()) as { message?: unknown; code?: unknown };

    if (typeof body.message === "string" && body.message.length > 0) {
      detail = `Discord API request failed: ${body.message}`;

      if (typeof body.code === "number") {
        detail += ` (code ${body.code})`;
      }
    }
  } catch {
    // Keep generic HTTP message.
  }

  if (response.status === 401) {
    return `${detail} Check DISCORD_BOT_TOKEN.`;
  }

  if (response.status === 403) {
    return `${detail} Ensure the bot can access the forum channel and has Send Messages in Threads permission (and MESSAGE_CONTENT intent for reads).`;
  }

  if (response.status === 404) {
    return `${detail} Check guild_id, forum_channel_id, and thread id.`;
  }

  return detail;
}
