import { describe, expect, it } from "vitest";
import { parseReviewDecision, parseReviewResult, reviewPassed } from "../../src/review/review-decision.js";

describe("parseReviewDecision", () => {
  it("parses approved review JSON", () => {
    expect(
      parseReviewDecision({
        status: "approved",
        summary: "Looks good.",
        required_changes: [],
      }),
    ).toEqual({
      status: "approved",
      summary: "Looks good.",
      requiredChanges: [],
    });
  });

  it("parses required changes", () => {
    expect(
      parseReviewDecision({
        status: "needs_changes",
        summary: "Missing test.",
        required_changes: ["Add regression test."],
      }),
    ).toEqual({
      status: "needs_changes",
      summary: "Missing test.",
      requiredChanges: ["Add regression test."],
    });
  });

  it("rejects invalid reviewer output", () => {
    expect(parseReviewDecision(undefined)).toEqual({
      status: "rejected",
      summary: "Reviewer did not write a valid review result.",
      requiredChanges: [],
    });
  });

  it("reports operational reviewer failures from stderr", () => {
    expect(
      parseReviewResult(undefined, undefined, {
        exitCode: 1,
        stderr: 'ERROR: {"message":"Invalid schema for response_format"}',
      }),
    ).toEqual({
      source: "missing",
      decision: {
        status: "rejected",
        summary: expect.stringContaining("Invalid schema for response_format"),
        requiredChanges: [],
      },
    });
  });

  it("detects stale builder result files", () => {
    expect(
      parseReviewResult({
        status: "fixed",
        summary: "Builder summary",
        required_changes: [],
      }),
    ).toEqual({
      source: "missing",
      decision: {
        status: "rejected",
        summary: expect.stringContaining('stale builder result with status "fixed"'),
        requiredChanges: [],
      },
    });
  });

  it("parses review JSON from codex last message", () => {
    const lastMessage =
      '{"status":"needs_changes","summary":"MySQL dump option risk.","required_changes":["Remove default --column-statistics=0."],"notes":[]}';

    expect(parseReviewResult(undefined, lastMessage)).toEqual({
      source: "last_message",
      decision: {
        status: "needs_changes",
        summary: "MySQL dump option risk.",
        requiredChanges: ["Remove default --column-statistics=0."],
      },
    });
  });

  it("parses review JSON from codex stderr when result files are missing", () => {
    const stderr = [
      '2026-05-25T14:30:12.664195Z ERROR codex_core::tools::router: error=patch rejected: writing is blocked by read-only sandbox',
      "codex",
      '{"status":"needs_changes","summary":"The patch adds Spatie dump configuration.","required_changes":["Do not default MYSQL_DUMP_EXTRA_OPTION to --column-statistics=0."],"notes":[]}',
      "tokens used",
      "19 394",
    ].join("\n");

    expect(parseReviewResult(undefined, undefined, { exitCode: 0, stderr })).toEqual({
      source: "agent_output",
      decision: {
        status: "needs_changes",
        summary: "The patch adds Spatie dump configuration.",
        requiredChanges: ["Do not default MYSQL_DUMP_EXTRA_OPTION to --column-statistics=0."],
      },
    });
  });
});

describe("reviewPassed", () => {
  it("requires all reviewers to approve", () => {
    expect(
      reviewPassed([
        {
          status: "approved",
          summary: "",
          requiredChanges: [],
        },
      ]),
    ).toBe(true);

    expect(
      reviewPassed([
        {
          status: "approved",
          summary: "",
          requiredChanges: [],
        },
        {
          status: "needs_changes",
          summary: "",
          requiredChanges: [],
        },
      ]),
    ).toBe(false);
  });
});
