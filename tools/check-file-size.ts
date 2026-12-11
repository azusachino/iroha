#!/usr/bin/env bun
/**
 * Fail when a tracked source file has grown past the size at which one file can still
 * hold one concern. Tests, generated output and fixtures are exempt; there is no allowlist.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dir, "..");
export const MAX_LINES = 400;

const SOURCE_SUFFIXES = [".go", ".py", ".svelte", ".ts"];
const EXEMPT_SUFFIXES = ["_test.go", ".test.ts", ".spec.ts", "_test.py", ".d.ts"];
const EXEMPT_MARKERS = [".gen."];
const EXEMPT_DIRECTORIES = new Set(["e2e", "node_modules", "testdata"]);

export interface Offender {
  path: string;
  lines: number;
}

function hasSuffix(filePath: string, suffixes: readonly string[]): boolean {
  return suffixes.some((suffix) => filePath.endsWith(suffix));
}

export function isSourceFile(filePath: string): boolean {
  return hasSuffix(filePath, SOURCE_SUFFIXES);
}

/** A test, a type declaration, generated output or a fixture is read as one artefact, not one concern. */
export function isExempt(filePath: string): boolean {
  if (hasSuffix(filePath, EXEMPT_SUFFIXES) || EXEMPT_MARKERS.some((marker) => filePath.includes(marker))) {
    return true;
  }
  const directories = filePath.split("/").slice(0, -1);
  return directories.some((directory) => EXEMPT_DIRECTORIES.has(directory));
}

/** Count lines of content: a final newline terminates the last line, it does not start another. */
export function countLines(text: string): number {
  if (text === "") {
    return 0;
  }
  const lines = text.split(/\r?\n/);
  return text.endsWith("\n") ? lines.length - 1 : lines.length;
}

/** Tracked source files over the limit, worst first; `candidates` are repo-relative POSIX paths. */
export function findOffenders(root: string, candidates: readonly string[]): Offender[] {
  const offenders: Offender[] = [];
  for (const filePath of candidates) {
    if (!isSourceFile(filePath) || isExempt(filePath)) {
      continue;
    }
    const lines = countLines(fs.readFileSync(path.join(root, filePath), "utf8"));
    if (lines > MAX_LINES) {
      offenders.push({ path: filePath, lines });
    }
  }
  return offenders.sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path));
}

export function trackedFiles(root: string = REPO_ROOT): string[] {
  const result = spawnSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`could not list tracked files in ${root}`);
  }
  return result.stdout.split("\0").filter(Boolean);
}

export function main(root: string = REPO_ROOT): number {
  let offenders: Offender[];
  try {
    offenders = findOffenders(root, trackedFiles(root));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`check-file-size: ${message}`);
    return 2;
  }
  if (offenders.length === 0) {
    console.log(`check-file-size: clean (every tracked source file is at most ${MAX_LINES} lines)`);
    return 0;
  }
  console.error(`check-file-size: ${offenders.length} tracked source file(s) over ${MAX_LINES} lines:`);
  for (const offender of offenders) {
    console.error(`  ${offender.path}: ${offender.lines} lines`);
  }
  console.error("Split the file by responsibility.");
  return 1;
}

if (import.meta.main) {
  process.exit(main());
}
