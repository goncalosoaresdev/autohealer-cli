import { describe, expect, it } from "vitest";
import { buildReviewFailureNotice, buildValidationFailureNotice } from "../../src/notifications/failure-notices.js";
import { formatFailureDescription } from "../../src/notifications/messages.js";

describe("buildReviewFailureNotice", () => {
  it("includes reviewer status, summary, and required changes", () => {
    const notice = buildReviewFailureNotice({
      reviewCyclesUsed: 3,
      maxReviewCycles: 3,
      reviewerCount: 1,
      decisions: [
        {
          status: "needs_changes",
          summary: "Default dump flag is risky.",
          requiredChanges: ["Make the dump option opt-in."],
        },
      ],
    });

    expect(notice.reason).toContain("3/3");
    expect(notice.details).toEqual(
      expect.arrayContaining([
        { name: "Review cycles", value: "3/3" },
        {
          name: "Reviewer 1 (needs_changes)",
          value: expect.stringContaining("Make the dump option opt-in."),
        },
      ]),
    );
  });
});

describe("buildValidationFailureNotice", () => {
  it("includes failed command output", () => {
    const notice = buildValidationFailureNotice({
      ok: false,
      results: [
        {
          command: "php artisan test",
          exitCode: 1,
          stdout: "",
          stderr: "FAILED Tests\\ExampleTest",
          stdoutLogPath: "/tmp/1.stdout.log",
          stderrLogPath: "/tmp/1.stderr.log",
        },
      ],
    });

    expect(notice.details).toEqual(
      expect.arrayContaining([
        { name: "Failed command", value: "php artisan test" },
        { name: "Exit code", value: "1" },
        { name: "Output (tail)", value: expect.stringContaining("FAILED Tests") },
      ]),
    );
  });
});

describe("formatFailureDescription", () => {
  it("renders reason and detail sections for Discord", () => {
    const description = formatFailureDescription("Review rejected the patch.", [
      { name: "Reviewer 1 (rejected)", value: "Unsafe default." },
    ]);

    expect(description).toContain("Review rejected the patch.");
    expect(description).toContain("**Reviewer 1 (rejected)**");
    expect(description).toContain("Unsafe default.");
  });
});
