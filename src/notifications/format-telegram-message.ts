import type { NotificationMessage } from "./notification-message.js";

const TELEGRAM_MESSAGE_MAX = 4096;

export function formatTelegramMessage(message: NotificationMessage): string {
  const sections = [`<b>${escapeHtml(message.title)}</b>`];

  if (message.description?.trim()) {
    sections.push("", escapeHtml(message.description.trim()));
  }

  for (const field of message.fields ?? []) {
    sections.push("", `<b>${escapeHtml(field.name)}</b>`, escapeHtml(field.value.trim()));
  }

  return truncateMessage(sections.join("\n"));
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function truncateMessage(value: string): string {
  if (value.length <= TELEGRAM_MESSAGE_MAX) {
    return value;
  }

  return `${value.slice(0, TELEGRAM_MESSAGE_MAX - 3)}...`;
}
