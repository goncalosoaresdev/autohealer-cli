export function abortSignalAfterSeconds(seconds: number): AbortSignal {
  return AbortSignal.timeout(seconds * 1000);
}

export function combineAbortSignals(...signals: AbortSignal[]): AbortSignal {
  if (signals.length === 0) {
    throw new Error("At least one abort signal is required.");
  }

  if (signals.length === 1) {
    return signals[0]!;
  }

  const controller = new AbortController();

  const forwardAbort = (signal: AbortSignal) => {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return;
    }

    signal.addEventListener(
      "abort",
      () => {
        controller.abort(signal.reason);
      },
      { once: true },
    );
  };

  for (const signal of signals) {
    forwardAbort(signal);
  }

  return controller.signal;
}
