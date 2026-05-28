import type { WorkflowConfig } from "../config/schema.js";
import type { NotificationMessage } from "./notification-message.js";

export type Notifier = {
  send(message: NotificationMessage): Promise<void>;
};

export type NotificationChannelId = "discord" | "telegram" | "teams";

export type NotificationChannelDefinition<TConfig> = {
  readonly id: NotificationChannelId;
  readConfig(notify: WorkflowConfig["notify"]): TConfig | undefined;
  create(config: TConfig): Notifier;
  collectRunSecrets?(config: TConfig): string[];
};
