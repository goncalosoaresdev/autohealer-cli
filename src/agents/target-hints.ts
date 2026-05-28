import type { Issue } from "../core/issue.js";

const filePathPattern = /(?:^|\s|\()((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9_]+)(?::\d+)?/g;

export function extractTargetHints(issue: Issue, limit = 8): string[] {
  const conversation =
    typeof issue.metadata.conversationMarkdown === "string" ? issue.metadata.conversationMarkdown : "";
  const candidates = [
    ...extractPaths(issue.stacktrace ?? ""),
    ...extractPaths(issue.culprit ?? ""),
    ...extractPaths(conversation),
    ...extractMetadataPaths(issue.metadata),
  ];
  const seen = new Set<string>();
  const hints: string[] = [];

  for (const candidate of candidates) {
    if (seen.has(candidate) || isVendorPath(candidate)) {
      continue;
    }

    seen.add(candidate);
    hints.push(candidate);

    if (hints.length >= limit) {
      break;
    }
  }

  return hints;
}

function extractPaths(value: string): string[] {
  return [...value.matchAll(filePathPattern)].map((match) => match[1]!).filter(Boolean);
}

function extractMetadataPaths(metadata: Record<string, unknown>): string[] {
  const values = Object.values(metadata).filter((value): value is string => typeof value === "string");

  return values.flatMap(extractPaths);
}

function isVendorPath(path: string): boolean {
  return path.includes("vendor/") || path.includes("node_modules/");
}
