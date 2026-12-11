#!/usr/bin/env bun
/**
 * Fail when a diff weakens the quality floor recorded in CONSTRAINTS.md.
 * Assertions are counted per test file: removed lines pair with added ones, only a net loss fails.
 */

import fs from "node:fs";

import { isActiveException, parseExceptions, sameException } from "./quality/constraints.ts";
import { parseBaseArg, parseDiff, workingDiff } from "./quality/diff.ts";
import { isTest, lineRuleViolations } from "./quality/floor-rules.ts";
import { pathMatchesScope } from "./quality/glob.ts";
import { ruleKey, thresholdViolations } from "./quality/thresholds.ts";

export * from "./quality/constraints.ts";
export * from "./quality/diff.ts";
export * from "./quality/floor-rules.ts";
export * from "./quality/glob.ts";
export * from "./quality/thresholds.ts";

export type Violation = [rule: string, path: string];

export function findFloorViolations(diff: string, constraintsContent?: string): Violation[] {
  const { added, removed, deleted } = parseDiff(diff);
  const violations: Violation[] = [];

  let resolvedConstraints = constraintsContent;
  if (resolvedConstraints === undefined) {
    try {
      resolvedConstraints = fs.readFileSync("CONSTRAINTS.md", "utf8");
    } catch {
      resolvedConstraints = "";
    }
  }

  const exceptions = resolvedConstraints ? parseExceptions(resolvedConstraints) : [];
  const diffAddedConstraints = added
    .filter((change) => change.path.endsWith("CONSTRAINTS.md"))
    .map((change) => change.text)
    .join("\n");

  if (diffAddedConstraints) {
    for (const exc of parseExceptions(diffAddedConstraints)) {
      if (!exceptions.some((existing) => sameException(existing, exc))) {
        exceptions.push(exc);
      }
    }
  }

  const activeExceptions = exceptions.filter((exc) => isActiveException(exc));

  function isExempted(rule: string, filePath: string): boolean {
    return activeExceptions.some(
      (exc) => (exc.rule === "*" || exc.rule === rule) && pathMatchesScope(filePath, exc.scope),
    );
  }

  function flag(rule: string, filePath: string): void {
    if (isExempted(rule, filePath)) {
      return;
    }
    if (!violations.some(([existingRule, existingPath]) => existingRule === rule && existingPath === filePath)) {
      violations.push([rule, filePath]);
    }
  }

  for (const change of added) {
    for (const rule of lineRuleViolations(change)) {
      flag(rule, change.path);
    }
    if (change.path.endsWith("CONSTRAINTS.md") && /^\|\s*(?:W|E)\d+\s*\|/.test(change.text)) {
      const rowExc = parseExceptions(change.text);
      if (rowExc.length === 0 || !isActiveException(rowExc[0])) {
        flag("new-exception", change.path);
      }
    }
  }

  for (const filePath of deleted) {
    if (isTest(filePath)) {
      flag("test-deleted", filePath);
    }
  }

  // Net count per test file: a rewritten assertion pairs with its replacement; only a loss is flagged.
  const ASSERTION = /\b(?:expect|assert(?:[A-Z]\w*)?|require|should)\b/;
  const net = new Map<string, number>();
  for (const [changes, step] of [[removed, 1], [added, -1]] as const) {
    for (const change of changes) {
      if (isTest(change.path) && !deleted.has(change.path) && ASSERTION.test(change.text)) {
        net.set(change.path, (net.get(change.path) ?? 0) + step);
      }
    }
  }
  for (const [filePath, count] of net) {
    if (count > 0) {
      flag("assertion-removed", filePath);
    }
  }

  const removedRules = removed.filter(
    (item) => item.path.endsWith("CONSTRAINTS.md") && ruleKey(item.text) !== null,
  );
  const addedRules = added.filter(
    (item) => item.path.endsWith("CONSTRAINTS.md") && ruleKey(item.text) !== null,
  );

  for (const old of removedRules) {
    const oldKey = ruleKey(old.text);
    const replacement = addedRules.find((item) => ruleKey(item.text) === oldKey);
    if (!replacement) {
      if (!/^\|\s*(?:W|E)\d+\s*\|/.test(old.text.trim())) {
        flag("rule-removed", old.path);
      }
      continue;
    }
    for (const rule of thresholdViolations(old.text, replacement.text)) {
      flag(rule, old.path);
    }
  }

  return violations;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const base = parseBaseArg(argv);
  let violations: Violation[];
  try {
    violations = findFloorViolations(workingDiff(base));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`quality-floor-guard: ${message}`);
    return 2;
  }
  if (violations.length === 0) {
    console.log("quality-floor-guard: clean");
    return 0;
  }
  console.error(`quality-floor-guard: ${violations.length} floor violation(s):`);
  for (const [rule, filePath] of violations) {
    console.error(`  [${rule}] ${filePath}`);
  }
  console.error("Fix the code or route a reviewed change through a tracked exception.");
  return 1;
}

if (import.meta.main) {
  process.exit(main());
}
