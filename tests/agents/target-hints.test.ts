import { describe, expect, it } from "vitest";
import { extractTargetHints } from "../../src/agents/target-hints.js";

describe("extractTargetHints", () => {
  it("extracts likely file paths from stacktrace and metadata", () => {
    expect(
      extractTargetHints({
        id: "123",
        provider: "sentry",
        title: "Backup failed",
        stacktrace: [
          "vendor/spatie/backup/src/Tasks/Backup/BackupJob.php:42 in run",
          "config/database.php:12 in include",
          "app/Console/Commands/BackupCommand.php:22 in handle",
        ].join("\n"),
        metadata: {
          filename: "config/backup.php",
        },
      }),
    ).toEqual(["config/database.php", "app/Console/Commands/BackupCommand.php", "config/backup.php"]);
  });

  it("deduplicates paths and limits results", () => {
    expect(
      extractTargetHints(
        {
          id: "123",
          provider: "sentry",
          title: "Error",
          stacktrace: "app/Foo.php:1 in x\napp/Foo.php:2 in y\napp/Bar.php:3 in z",
          metadata: {},
        },
        1,
      ),
    ).toEqual(["app/Foo.php"]);
  });
});
