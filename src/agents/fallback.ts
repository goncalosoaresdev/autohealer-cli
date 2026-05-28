import type { AgentConfig } from "../config/schema.js";

export type AgentAttempt = {
  label: string;
  agent: AgentConfig;
  isFallback: boolean;
};

export function agentAttempts(agentName: string, agent: AgentConfig): AgentAttempt[] {
  const attempts: AgentAttempt[] = [
    {
      label: agentName,
      agent,
      isFallback: false,
    },
  ];

  if (agent.fallback && agent.fallback !== agent.type) {
    attempts.push({
      label: `${agentName}:${agent.fallback}`,
      agent: {
        ...agent,
        type: agent.fallback,
        fallback: undefined,
      },
      isFallback: true,
    });
  }

  return attempts;
}

export function shouldRunFallback(exitCode: number | null, hasChanges: boolean): boolean {
  return exitCode !== 0 || !hasChanges;
}
