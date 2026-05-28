import { selectPatchCandidate, type PatchCandidate, type PatchSelectionResult } from "../review/patch-selection.js";

export type BuilderRaceTask = {
  key: string;
};

export type BuilderRaceInput<TTask extends BuilderRaceTask> = {
  tasks: TTask[];
  runTask: (task: TTask, signal: AbortSignal) => Promise<PatchCandidate>;
  validateCandidate: (candidate: PatchCandidate) => Promise<boolean>;
  onSpeculativeWinner?: (candidate: PatchCandidate) => void;
  log?: (message: string) => void;
};

export type BuilderRaceResult = {
  candidates: PatchCandidate[];
  selection: PatchSelectionResult;
  speculativeWinner: boolean;
};

export async function runBuilderRace<TTask extends BuilderRaceTask>(
  input: BuilderRaceInput<TTask>,
): Promise<BuilderRaceResult> {
  if (input.tasks.length === 0) {
    return {
      candidates: [],
      selection: {
        ok: false,
        reason: "No builder candidate exited successfully with changes.",
      },
      speculativeWinner: false,
    };
  }

  const controllers = input.tasks.map(() => new AbortController());
  const candidates: PatchCandidate[] = new Array(input.tasks.length);
  let lockedWinner: PatchCandidate | null = null;
  let locking = false;

  const tryLockWinner = async (candidate: PatchCandidate) => {
    if (lockedWinner || locking) {
      return;
    }

    if (candidate.exitCode !== 0 || !candidate.hasChanges || candidate.cancelled) {
      return;
    }

    locking = true;
    const validationPassed = await input.validateCandidate(candidate);
    candidate.validationPassed = validationPassed;
    locking = false;

    if (!validationPassed || lockedWinner) {
      return;
    }

    lockedWinner = candidate;
    for (const controller of controllers) {
      controller.abort();
    }

    input.log?.(
      `Speculative winner: ${candidate.agentName}-${candidate.instance} (${candidate.workspacePath})`,
    );
    input.onSpeculativeWinner?.(candidate);
  };

  await Promise.all(
    input.tasks.map(async (task, index) => {
      const candidate = await input.runTask(task, controllers[index]!.signal);
      candidates[index] = candidate;

      if (!controllers[index]!.signal.aborted) {
        await tryLockWinner(candidate);
      }
    }),
  );

  const settledCandidates = candidates.filter(
    (candidate): candidate is PatchCandidate => candidate !== undefined,
  );

  if (lockedWinner) {
    return {
      candidates: settledCandidates,
      selection: {
        ok: true,
        candidate: lockedWinner,
      },
      speculativeWinner: true,
    };
  }

  return {
    candidates: settledCandidates,
    selection: selectPatchCandidate(settledCandidates),
    speculativeWinner: false,
  };
}

/** Runs builders one at a time; stops after the first validated winner to reduce agent cost. */
export async function runBuilderSequential<TTask extends BuilderRaceTask>(
  input: BuilderRaceInput<TTask>,
): Promise<BuilderRaceResult> {
  if (input.tasks.length === 0) {
    return {
      candidates: [],
      selection: {
        ok: false,
        reason: "No builder candidate exited successfully with changes.",
      },
      speculativeWinner: false,
    };
  }

  const candidates: PatchCandidate[] = [];
  let lockedWinner: PatchCandidate | null = null;

  for (const task of input.tasks) {
    if (lockedWinner) {
      break;
    }

    const candidate = await input.runTask(task, new AbortController().signal);
    candidates.push(candidate);

    if (candidate.exitCode !== 0 || !candidate.hasChanges || candidate.cancelled) {
      continue;
    }

    const validationPassed = await input.validateCandidate(candidate);
    candidate.validationPassed = validationPassed;

    if (!validationPassed) {
      continue;
    }

    lockedWinner = candidate;
    input.log?.(
      `Sequential winner: ${candidate.agentName}-${candidate.instance} (${candidate.workspacePath})`,
    );
    input.onSpeculativeWinner?.(candidate);
  }

  if (lockedWinner) {
    return {
      candidates,
      selection: {
        ok: true,
        candidate: lockedWinner,
      },
      speculativeWinner: true,
    };
  }

  return {
    candidates,
    selection: selectPatchCandidate(candidates),
    speculativeWinner: false,
  };
}
