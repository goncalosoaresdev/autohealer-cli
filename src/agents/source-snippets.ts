import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { Issue } from "../core/issue.js";

const CONTEXT_LINES = 30;
const MAX_SNIPPETS = 3;
const MAX_FILE_BYTES = 256 * 1024;

const stackFramePattern = /((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9_]+):(\d+)/g;
const filePathPattern = /(?:^|\s|\()((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9_]+)(?::\d+)?/g;

export type SnippetRequest = {
  relativePath: string;
  line?: number;
};

export function collectSnippetRequests(issue: Issue, targetHints: string[]): SnippetRequest[] {
  const requests = new Map<string, SnippetRequest>();

  const addRequest = (relativePath: string, line?: number) => {
    if (isVendorPath(relativePath)) {
      return;
    }

    const existing = requests.get(relativePath);

    if (!existing) {
      requests.set(relativePath, { relativePath, line });
      return;
    }

    if (line && !existing.line) {
      requests.set(relativePath, { relativePath, line });
    }
  };

  for (const match of issue.stacktrace?.matchAll(stackFramePattern) ?? []) {
    const relativePath = match[1];
    const line = Number(match[2]);

    if (relativePath && Number.isFinite(line)) {
      addRequest(relativePath, line);
    }
  }

  for (const hint of targetHints) {
    if (requests.size >= MAX_SNIPPETS) {
      break;
    }

    addRequest(hint);
  }

  for (const match of issue.stacktrace?.matchAll(filePathPattern) ?? []) {
    if (requests.size >= MAX_SNIPPETS) {
      break;
    }

    const relativePath = match[1];
    if (relativePath) {
      addRequest(relativePath);
    }
  }

  return [...requests.values()].slice(0, MAX_SNIPPETS);
}

export async function loadSourceSnippets(workspacePath: string, requests: SnippetRequest[]): Promise<string> {
  if (requests.length === 0) {
    return "No source snippets were available.";
  }

  const blocks: string[] = [];

  for (const request of requests) {
    const snippet = await readSnippet(workspacePath, request);

    if (!snippet) {
      continue;
    }

    blocks.push(snippet);
  }

  if (blocks.length === 0) {
    return "No source snippets could be loaded from the target files.";
  }

  return blocks.join("\n\n");
}

async function readSnippet(workspacePath: string, request: SnippetRequest): Promise<string | undefined> {
  const absolutePath = await resolveWorkspaceFile(workspacePath, request.relativePath);

  if (!absolutePath) {
    return undefined;
  }

  let content: string;

  try {
    const raw = await readFile(absolutePath);
    if (raw.byteLength > MAX_FILE_BYTES) {
      return undefined;
    }

    content = raw.toString("utf8");
  } catch {
    return undefined;
  }

  if (content.includes("\u0000")) {
    return undefined;
  }

  const lines = content.split("\n");
  const header = request.line
    ? `### ${request.relativePath} (around line ${request.line})`
    : `### ${request.relativePath}`;
  const excerpt = request.line ? excerptAroundLine(lines, request.line) : excerptFromStart(lines);

  return `${header}\n\n\`\`\`\n${excerpt}\n\`\`\``;
}

function excerptAroundLine(lines: string[], lineNumber: number): string {
  const index = Math.max(0, Math.min(lines.length - 1, lineNumber - 1));
  const start = Math.max(0, index - CONTEXT_LINES);
  const end = Math.min(lines.length, index + CONTEXT_LINES + 1);
  const excerptLines = lines.slice(start, end);
  const firstLineNumber = start + 1;

  return excerptLines.map((line, offset) => `${firstLineNumber + offset}: ${line}`).join("\n");
}

function excerptFromStart(lines: string[]): string {
  const end = Math.min(lines.length, CONTEXT_LINES * 2 + 1);

  return lines
    .slice(0, end)
    .map((line, index) => `${index + 1}: ${line}`)
    .join("\n");
}

function isVendorPath(path: string): boolean {
  return path.includes("vendor/") || path.includes("node_modules/");
}

async function resolveWorkspaceFile(workspacePath: string, relativePath: string): Promise<string | undefined> {
  const normalized = relativePath.replace(/^\/+/, "");
  const absolutePath = resolve(workspacePath, normalized);
  let realWorkspacePath: string;
  let realAbsolutePath: string;

  try {
    [realWorkspacePath, realAbsolutePath] = await Promise.all([
      realpath(workspacePath),
      realpath(absolutePath),
    ]);
  } catch {
    return undefined;
  }

  const pathWithinWorkspace = relative(realWorkspacePath, realAbsolutePath);

  if (pathWithinWorkspace.startsWith("..") || isAbsolute(pathWithinWorkspace)) {
    return undefined;
  }

  return realAbsolutePath;
}
