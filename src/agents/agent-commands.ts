import type { AgentConfig } from "../config/schema.js";

export const AGENT_EXECUTABLE_BY_TYPE: Record<AgentConfig["type"], string> = {
  claude: "claude",
  codex: "codex",
  cursor: "agent",
  opencode: "opencode",
  gemini: "gemini",
  copilot: "copilot",
};

export function resolveAgentExecutable(type: AgentConfig["type"]): string {
  return AGENT_EXECUTABLE_BY_TYPE[type];
}
