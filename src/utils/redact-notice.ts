import type { RunFailureNotice } from "../notifications/messages.js";
import { redactSecrets } from "./redact.js";

export function redactFailureNotice(notice: RunFailureNotice, secrets: string[]): RunFailureNotice {
  return {
    reason: redactSecrets(notice.reason, secrets),
    details: notice.details?.map((detail) => ({
      name: detail.name,
      value: redactSecrets(detail.value, secrets),
    })),
  };
}
