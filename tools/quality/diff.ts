/** Read the working diff against a base and split it into added and removed lines. */

import { spawnSync } from "node:child_process";

export interface Change {
  path: string;
  text: string;
}

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

export function parseDiff(diff: string): {
  added: Change[];
  removed: Change[];
  deleted: Set<string>;
} {
  const added: Change[] = [];
  const removed: Change[] = [];
  const deleted = new Set<string>();
  let currentPath = "";
  let oldPath = "";

  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("--- ")) {
      oldPath = stripPrefix(line.slice(4), "a/");
    } else if (line.startsWith("+++ ")) {
      const newPath = stripPrefix(line.slice(4), "b/");
      currentPath = newPath === "/dev/null" ? oldPath : newPath;
      if (newPath === "/dev/null") {
        deleted.add(currentPath);
      }
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      added.push({ path: currentPath, text: line.slice(1) });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      removed.push({ path: currentPath, text: line.slice(1) });
    }
  }

  return { added, removed, deleted };
}

function git(args: string[], diffExit = false): string | null {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status === 0 || (diffExit && result.status === 1)) {
    return result.stdout ?? "";
  }
  return null;
}

export function workingDiff(base: string): string {
  const mergeBase = git(["merge-base", base, "HEAD"]);
  if (!mergeBase || !mergeBase.trim()) {
    throw new Error(`no merge base against ${base}`);
  }
  const tracked = git(["diff", "--unified=0", mergeBase.trim(), "--"]);
  if (tracked === null) {
    throw new Error(`could not diff against ${mergeBase.trim()}`);
  }
  const untracked = git(["ls-files", "--others", "--exclude-standard"]);
  if (untracked === null) {
    throw new Error("could not list untracked files");
  }
  const diffs = [tracked];
  for (const filePath of untracked.split(/\r?\n/)) {
    if (!filePath) {
      continue;
    }
    const diff = git(["diff", "--no-index", "--unified=0", "/dev/null", "--", filePath], true);
    if (diff === null) {
      throw new Error(`could not diff untracked file ${filePath}`);
    }
    diffs.push(diff);
  }
  return diffs.join("\n");
}

export function parseBaseArg(argv: string[]): string {
  let base = "origin/main";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--base" && i + 1 < argv.length) {
      base = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--base=")) {
      base = arg.slice("--base=".length);
    }
  }
  return base;
}
