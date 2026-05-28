import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PULL_REQUEST_LABELS, ensurePullRequestLabels } from "../../../src/repositories/github/github-labels.js";

describe("ensurePullRequestLabels", () => {
  it("creates missing labels and adds them to the pull request", async () => {
    const getLabel = vi.fn().mockRejectedValue(new Error("not found"));
    const createLabel = vi.fn().mockResolvedValue({});
    const addLabels = vi.fn().mockResolvedValue({});

    const octokit = {
      issues: {
        getLabel,
        createLabel,
        addLabels,
      },
    } as never;

    await ensurePullRequestLabels(octokit, "my-org", "backend-api", 42);

    expect(createLabel).toHaveBeenCalledTimes(DEFAULT_PULL_REQUEST_LABELS.length);
    expect(addLabels).toHaveBeenCalledWith({
      owner: "my-org",
      repo: "backend-api",
      issue_number: 42,
      labels: [...DEFAULT_PULL_REQUEST_LABELS],
    });
  });

  it("reuses existing labels without recreating them", async () => {
    const getLabel = vi.fn().mockResolvedValue({});
    const createLabel = vi.fn();
    const addLabels = vi.fn().mockResolvedValue({});

    const octokit = {
      issues: {
        getLabel,
        createLabel,
        addLabels,
      },
    } as never;

    await ensurePullRequestLabels(octokit, "my-org", "backend-api", 7);

    expect(createLabel).not.toHaveBeenCalled();
    expect(addLabels).toHaveBeenCalledOnce();
  });
});
