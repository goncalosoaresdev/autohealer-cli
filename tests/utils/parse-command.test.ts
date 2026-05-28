import { describe, expect, it } from "vitest";
import { parseValidationCommand, UnsafeValidationCommandError } from "../../src/utils/parse-command.js";

describe("parseValidationCommand", () => {
  it("parses a simple command into executable and args", () => {
    expect(parseValidationCommand("npm test")).toEqual({
      executable: "npm",
      args: ["test"],
    });
  });

  it("supports quoted arguments", () => {
    expect(parseValidationCommand('php artisan test --filter "My Test"')).toEqual({
      executable: "php",
      args: ["artisan", "test", "--filter", "My Test"],
    });
  });

  it("rejects shell chaining", () => {
    expect(() => parseValidationCommand("npm test && npm run lint")).toThrow(UnsafeValidationCommandError);
  });
});
