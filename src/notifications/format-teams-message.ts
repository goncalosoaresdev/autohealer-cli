import type { NotificationMessage } from "./notification-message.js";

const TEAMS_TEXT_MAX = 4000;
const TEAMS_FIELD_VALUE_MAX = 1000;

export type TeamsAdaptiveCardContent = {
  $schema: "http://adaptivecards.io/schemas/adaptive-card.json";
  type: "AdaptiveCard";
  version: "1.4";
  body: Array<Record<string, unknown>>;
};

export type TeamsWebhookPayload = {
  type: "message";
  attachments: Array<{
    contentType: "application/vnd.microsoft.card.adaptive";
    contentUrl: null;
    content: TeamsAdaptiveCardContent;
  }>;
};

export function formatTeamsMessage(message: NotificationMessage): TeamsWebhookPayload {
  const body: Array<Record<string, unknown>> = [
    {
      type: "TextBlock",
      text: truncateText(message.title, TEAMS_TEXT_MAX),
      size: "Large",
      weight: "Bolder",
      wrap: true,
    },
  ];

  if (message.description?.trim()) {
    body.push({
      type: "TextBlock",
      text: truncateText(message.description.trim(), TEAMS_TEXT_MAX),
      wrap: true,
      isSubtle: true,
    });
  }

  const facts = (message.fields ?? [])
    .filter((field) => field.name.trim() && field.value.trim())
    .map((field) => ({
      title: truncateText(field.name.trim(), TEAMS_FIELD_VALUE_MAX),
      value: truncateText(field.value.trim(), TEAMS_FIELD_VALUE_MAX),
    }));

  if (facts.length > 0) {
    body.push({
      type: "FactSet",
      facts,
    });
  }

  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body,
        },
      },
    ],
  };
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3)}...`;
}
