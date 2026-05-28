export type PatchCandidate = {
  agentName: string;
  instance: number;
  workspacePath: string;
  branchName: string;
  exitCode: number | null;
  hasChanges: boolean;
  validationPassed?: boolean;
  cancelled?: boolean;
  diff: string;
  completedOrder: number;
};

export type PatchSelectionResult =
  | {
      ok: true;
      candidate: PatchCandidate;
    }
  | {
      ok: false;
      reason: string;
    };

export function selectPatchCandidate(candidates: PatchCandidate[]): PatchSelectionResult {
  const eligibleCandidates = candidates.filter((candidate) => {
    return (
      !candidate.cancelled &&
      candidate.exitCode === 0 &&
      candidate.hasChanges &&
      candidate.validationPassed !== false
    );
  });

  if (eligibleCandidates.length === 0) {
    return {
      ok: false,
      reason: "No builder candidate exited successfully with changes.",
    };
  }

  const [candidate] = [...eligibleCandidates].sort((left, right) => {
    const diffSize = byteLength(left.diff) - byteLength(right.diff);

    if (diffSize !== 0) {
      return diffSize;
    }

    return left.completedOrder - right.completedOrder;
  });

  return {
    ok: true,
    candidate,
  };
}

function byteLength(value: string): number {
  return Buffer.byteLength(value, "utf8");
}
