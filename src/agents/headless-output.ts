import type { AgentConfig } from "../config/schema.js";
import { extractClaudePrintOutput } from "./claude-agent.js";
import { extractCopilotPrintOutput } from "./copilot-agent.js";
import { extractCursorPrintOutput } from "./cursor-agent.js";
import { extractGeminiPrintOutput } from "./gemini-agent.js";
import { extractOpencodePrintOutput } from "./opencode-agent.js";

const HEADLESS_AGENT_TYPES = new Set<AgentConfig["type"]>(["claude", "cursor", "opencode", "gemini", "copilot"]);

export function isHeadlessAgentType(type: AgentConfig["type"]): boolean {
  return HEADLESS_AGENT_TYPES.has(type);
}

export function extractHeadlessAgentOutput(type: AgentConfig["type"], stdout: string): string | undefined {
  switch (type) {
    case "claude":
      return extractClaudePrintOutput(stdout);
    case "cursor":
      return extractCursorPrintOutput(stdout);
    case "opencode":
      return extractOpencodePrintOutput(stdout);
    case "gemini":
      return extractGeminiPrintOutput(stdout);
    case "copilot":
      return extractCopilotPrintOutput(stdout);
    default:
      return undefined;
  }
}
