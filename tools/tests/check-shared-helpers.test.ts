import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { findViolations } from "../check-shared-helpers.ts";

const tempDirs: string[] = [];
const SHARED = "packages/iroha-shared/src/format/date.ts";

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "iroha-shared-helpers-"));
  tempDirs.push(root);
  return root;
}

function write(root: string, relative: string, text: string): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const REINLINED_COPY = [
  "function calendarDate(value: string | null): string | null {",
  "  const date = value?.slice(0, 10);",
  "  if (!date || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return null;",
  "  return date;",
  "}",
  "",
].join("\n");

describe("check-shared-helpers", () => {
  test("clean tree passes", () => {
    const root = makeRoot();
    write(root, "apps/iroha-web/src/lib/public/media.ts", 'import { parseCalendarDate } from "@iroha/shared/format/date";\n');
    write(root, SHARED, REINLINED_COPY);

    expect(findViolations(root)).toEqual([]);
  });

  test("planted re-inlined copy is reported at its first read line", () => {
    const root = makeRoot();
    write(root, SHARED, REINLINED_COPY);
    write(root, "apps/iroha-web/src/lib/public/manga.ts", `// header\n${REINLINED_COPY}`);

    expect(findViolations(root)).toEqual([
      "apps/iroha-web/src/lib/public/manga.ts:3: calendar-date round-trip belongs in " + SHARED,
    ]);
  });

  test("no-space slice(0,10) variant is caught", () => {
    const root = makeRoot();
    write(
      root,
      "packages/iroha-shared/src/theme-ui/Planted.ts",
      'const d = v.slice(0,10);\nif (!/^\\d{4}-\\d{2}-\\d{2}$/.test(d)) throw new Error();\n',
    );

    expect(findViolations(root)).toEqual([
      "packages/iroha-shared/src/theme-ui/Planted.ts:1: calendar-date round-trip belongs in " + SHARED,
    ]);
  });

  test("shared home itself is allowed", () => {
    const root = makeRoot();
    write(root, SHARED, REINLINED_COPY);

    expect(findViolations(root)).toEqual([]);
  });

  test("slice after toISOString is output formatting, not a read", () => {
    const root = makeRoot();
    write(
      root,
      "apps/iroha-web/src/lib/format.ts",
      [
        "export function day(d: Date): string {",
        "  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(iso)) return iso;",
        "  return d.toISOString().slice(0, 10);",
        "}",
        "",
      ].join("\n"),
    );

    expect(findViolations(root)).toEqual([]);
  });

  test("a read without the shape test is not a round-trip", () => {
    const root = makeRoot();
    write(root, "apps/iroha-web/src/lib/title.ts", "export const head = (s: string) => s.slice(0, 10);\n");

    expect(findViolations(root)).toEqual([]);
  });

  test("build output and node_modules are skipped", () => {
    const root = makeRoot();
    write(root, "apps/iroha-web/dist/copy.js", REINLINED_COPY);
    write(root, "apps/iroha-web/node_modules/pkg/copy.ts", REINLINED_COPY);
    write(root, "apps/iroha-web/.svelte-kit/output/copy.ts", REINLINED_COPY);

    expect(findViolations(root)).toEqual([]);
  });
});
