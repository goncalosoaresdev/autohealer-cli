export type AgentConcurrencyLimiter = {
  run<T>(task: () => Promise<T>): Promise<T>;
};

/** No-op limiter — runs tasks immediately. */
export function unlimitedAgentConcurrency(): AgentConcurrencyLimiter {
  return {
    run: (task) => task(),
  };
}

/** Limits how many agent CLI processes can run at once across a workflow run. */
export function createAgentConcurrencyLimiter(maxConcurrent: number): AgentConcurrencyLimiter {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new Error("max_concurrent_agents must be a positive integer.");
  }

  let active = 0;
  const queue: Array<() => void> = [];

  const pump = () => {
    while (active < maxConcurrent && queue.length > 0) {
      active += 1;
      const resume = queue.shift()!;

      resume();
    }
  };

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const execute = () => {
          void task()
            .then(resolve, reject)
            .finally(() => {
              active -= 1;
              pump();
            });
        };

        if (active < maxConcurrent) {
          active += 1;
          execute();
          return;
        }

        queue.push(execute);
      });
    },
  };
}
