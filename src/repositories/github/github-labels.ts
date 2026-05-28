import type { Octokit } from "@octokit/rest";

export const DEFAULT_PULL_REQUEST_LABELS = ["autohealer", "ai-fix"] as const;

export async function ensurePullRequestLabels(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labels: readonly string[] = DEFAULT_PULL_REQUEST_LABELS,
): Promise<void> {
  for (const label of labels) {
    try {
      await octokit.issues.getLabel({
        owner,
        repo,
        name: label,
      });
    } catch {
      await octokit.issues.createLabel({
        owner,
        repo,
        name: label,
        color: label === "autohealer" ? "1d76db" : "0e8a16",
      });
    }
  }

  await octokit.issues.addLabels({
    owner,
    repo,
    issue_number: issueNumber,
    labels: [...labels],
  });
}
