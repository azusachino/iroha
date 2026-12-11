/** The line patterns whose addition weakens the quality floor, and which files count as tests. */

import type { Change } from "./diff.ts";
import { escapeRegex } from "./regex.ts";

// Each literal is assembled from two pieces so no added line of this file matches it.
const SUPPRESSION_LITERALS = [
  "@ts-" + "ignore",
  "@ts-" + "nocheck",
  "eslint-" + "disable",
  "biome-" + "ignore",
  "svelte-" + "ignore",
  "# no" + "qa",
  "#" + "noqa",
  "# type:" + " ignore",
  "# type:" + "ignore",
  "# pragma:" + " no cover",
  "# pragma:" + "no cover",
  "istanbul " + "ignore",
  "nosem" + "grep",
  "gitleaks:" + "allow",
  "Stryker " + "disable",
  "//" + " nolint",
  "//" + "nolint",
];

const SUPPRESSIONS = new RegExp(SUPPRESSION_LITERALS.map(escapeRegex).join("|"));
const STUBS = new RegExp(
  "throw new (?:Error|NotImplementedError).*not\\s+implemented|" +
    "raise Not" +
    "ImplementedError|catch\\s*\\([^)]*\\)\\s*\\{\\s*\\}|" +
    "catch\\s*\\{\\s*\\}|\\bTO" +
    "DO\\b|\\bpass\\s+#\\s*stub",
  "i",
);
const SKIPS = new RegExp(
  "\\.(?:sk" +
    "ip|to" +
    "do)\\b|\\bxit\\s*\\(|\\bxdescribe\\s*\\(|" +
    "@pytest\\.mark\\.sk" +
    "ip|" +
    "@unittest\\.sk" +
    "ip|\\bt\\.Skip\\s*\\(",
);

export function isTest(filePath: string): boolean {
  return /(?:\.test\.|\.spec\.|_test\.|(?:^|\/)test_)/.test(filePath);
}

/** The floor rules a single added line breaks, in the order the guard reports them. */
export function lineRuleViolations(change: Change): string[] {
  const rules: string[] = [];
  if (SUPPRESSIONS.test(change.text)) {
    rules.push("silenced-checker");
  }
  if (STUBS.test(change.text)) {
    rules.push("unfinished-work");
  }
  if (SKIPS.test(change.text)) {
    rules.push("test-made-easier");
  }
  return rules;
}
