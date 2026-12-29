import { expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dir, "../..");
// A formatter called with no locale, or with `undefined`, follows the browser.
const BROWSER_LOCALE_RE =
  /(?:\.toLocale(?:Date|Time)?String|\bIntl\.(?:DateTimeFormat|NumberFormat|RelativeTimeFormat|ListFormat|PluralRules))\(\s*(?:\)|undefined\b)/g;

function browserLocaleCalls(text: string): number[] {
  return [...text.matchAll(BROWSER_LOCALE_RE)].map(
    (match) => text.slice(0, match.index).split("\n").length,
  );
}

test("finds formatters that follow the browser's locale", () => {
  expect(browserLocaleCalls("value.toLocaleString()")).toEqual([1]);
  expect(browserLocaleCalls("\ndate.toLocaleDateString(undefined, {})")).toEqual([2]);
  expect(browserLocaleCalls("new Intl.NumberFormat(\n  undefined, {})")).toEqual([1]);
  expect(browserLocaleCalls("value.toLocaleString(DISPLAY_LOCALE)")).toEqual([]);
  expect(browserLocaleCalls('new Intl.DateTimeFormat("sv-SE", {})')).toEqual([]);
});

test("every formatter in the web tree names its locale (DISPLAY_LOCALE)", () => {
  const violations: string[] = [];
  let scanned = 0;
  for (const root of ["apps/iroha-web/src", "packages/iroha-shared/src"]) {
    for (const file of new Bun.Glob("**/*.{ts,svelte}").scanSync(path.join(REPO_ROOT, root))) {
      if (file.endsWith(".test.ts")) continue;
      scanned++;
      const text = fs.readFileSync(path.join(REPO_ROOT, root, file), "utf8");
      violations.push(...browserLocaleCalls(text).map((line) => `${root}/${file}:${line}`));
    }
  }
  expect(scanned).toBeGreaterThan(100);
  expect(violations.sort()).toEqual([]);
});
