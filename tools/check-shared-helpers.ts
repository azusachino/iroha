#!/usr/bin/env bun
/**
 * Fail if the calendar-date round-trip is re-implemented outside its shared home.
 *
 * Why this rule exists: the sign-off verifier copied apps/iroha-web/src/lib/public/media.ts
 * into scratch, re-inlined a private calendarDate copy, and dropped the shared import. All
 * five media tests still passed, so a third copy could return with every gate green. Only
 * deleting the shared helper broke a test. This checker turns "one definition" into a gate.
 *
 * The round-trip is a file that reads a value's leading ten characters with `.slice(0, 10)`
 * and also tests the `YYYY-MM-DD` shape with `/^\d{4}-\d{2}-\d{2}$/`. Only that pair is
 * flagged. `toISOString().slice(0, 10)` is output formatting, not a read, and is not flagged.
 */

import fs from "node:fs";
import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dir, "..");

export const SHARED_HOME_RELATIVE = "packages/iroha-shared/src/format/date.ts";
const SCAN_ROOTS = ["apps", "packages", "tools"];
const SOURCE_SUFFIXES = new Set([".js", ".svelte", ".ts", ".tsx"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "coverage", ".svelte-kit"]);
// The checker's own file and its test necessarily spell out the patterns they detect.
const SELF_FILES = new Set([
  "tools/check-shared-helpers.ts",
  "tools/tests/check-shared-helpers.test.ts",
]);

// A read: `.slice(0, 10)` whose receiver is not a call result such as `toISOString()`.
const READ_RE = /(?<!\))\??\.slice\(\s*0\s*,\s*10\s*\)/;
// The shape test, as written in source: /^\d{4}-\d{2}-\d{2}$/
const SHAPE_RE = /\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$/;

function toPosixRelative(filePath: string, root: string): string {
  return path.relative(root, filePath).split(path.sep).join("/");
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      results.push(...walkFiles(path.join(dir, entry.name)));
    } else if (entry.isFile()) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results.sort();
}

export function findViolations(root: string = REPO_ROOT): string[] {
  const violations: string[] = [];
  for (const scanRoot of SCAN_ROOTS) {
    const scanDir = path.join(root, scanRoot);
    if (!fs.existsSync(scanDir) || !fs.statSync(scanDir).isDirectory()) continue;
    for (const filePath of walkFiles(scanDir)) {
      if (!SOURCE_SUFFIXES.has(path.extname(filePath))) continue;
      const relative = toPosixRelative(filePath, root);
      if (relative === SHARED_HOME_RELATIVE || SELF_FILES.has(relative)) continue;
      const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
      if (!lines.some((line) => SHAPE_RE.test(line))) continue;
      const readIdx = lines.findIndex((line) => READ_RE.test(line));
      if (readIdx === -1) continue;
      violations.push(
        `${relative}:${readIdx + 1}: calendar-date round-trip belongs in ${SHARED_HOME_RELATIVE}`,
      );
    }
  }
  return violations.sort();
}

export function main(): number {
  const violations = findViolations();
  if (violations.length > 0) {
    console.error("Shared helper check failed:");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    return 1;
  }
  console.log("Shared helpers: calendar-date round-trip has one definition");
  return 0;
}

if (import.meta.main) {
  process.exit(main());
}
