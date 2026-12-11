import { afterEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { countLines, findOffenders, isExempt, main, MAX_LINES } from "../check-file-size.ts";
const tempDirs: string[] = [];

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "iroha-file-size-"));
  tempDirs.push(root);
  return root;
}

function writeFile(root: string, relPath: string, content: string): string {
  const target = path.join(root, relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return relPath;
}

function writeLines(root: string, relPath: string, count: number): string {
  const body = Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n");
  return writeFile(root, relPath, `${body}\n`);
}

function initRepo(): string {
  const root = makeRoot();
  const init = spawnSync("git", ["init", "-q"], { cwd: root, encoding: "utf8" });
  expect(init.status).toBe(0);
  return root;
}

function stage(root: string, relPath: string): void {
  const add = spawnSync("git", ["add", "--", relPath], { cwd: root, encoding: "utf8" });
  expect(add.status).toBe(0);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("check-file-size", () => {
  test("counts content lines, not the trailing newline", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("one\n")).toBe(1);
    expect(countLines("one\ntwo\n")).toBe(2);
    expect(countLines("one\ntwo")).toBe(2);
    expect(countLines("one\r\ntwo\r\n")).toBe(2);
  });

  test("a 400-line TypeScript file passes", () => {
    const root = makeRoot();
    const file = writeLines(root, "apps/iroha-web/src/lib/exactly.ts", MAX_LINES);

    expect(findOffenders(root, [file])).toEqual([]);
  });

  test("a 401-line TypeScript file fails", () => {
    const root = makeRoot();
    const file = writeLines(root, "apps/iroha-web/src/lib/over.ts", MAX_LINES + 1);

    expect(findOffenders(root, [file])).toEqual([{ path: file, lines: MAX_LINES + 1 }]);
  });

  test("a Python file over the limit fails", () => {
    const root = makeRoot();
    const file = writeLines(root, "scripts/wide_script.py", 900);

    expect(findOffenders(root, [file])).toEqual([{ path: file, lines: 900 }]);
  });

  test("a 900-line test file is ignored", () => {
    const root = makeRoot();
    const files = [
      writeLines(root, "apps/iroha-web/src/lib/huge.test.ts", 900),
      writeLines(root, "apps/iroha-web/src/lib/huge.spec.ts", 900),
      writeLines(root, "apps/iroha-server/pkg/wide_test.go", 900),
      writeLines(root, "scripts/wide_test.py", 900),
    ];

    expect(findOffenders(root, files)).toEqual([]);
  });

  test("generated output, declarations, fixtures and vendored code are ignored", () => {
    const root = makeRoot();
    const files = [
      writeLines(root, "packages/iroha-shared/src/api.gen.ts", 900),
      writeLines(root, "packages/iroha-shared/src/client.d.ts", 900),
      writeLines(root, "apps/iroha-web/e2e/flow.ts", 900),
      writeLines(root, "apps/iroha-server/pkg/sample/testdata/fixture.go", 900),
      writeLines(root, "node_modules/some-package/index.ts", 900),
      writeLines(root, "docs/sample.md", 900),
    ];

    expect(files.filter(isExempt)).toHaveLength(5);
    expect(isExempt("apps/iroha-web/src/lib/live.ts")).toBe(false);
    expect(findOffenders(root, files)).toEqual([]);
  });

  test("worst offender is reported first regardless of git order", () => {
    const root = makeRoot();
    const files = [
      writeLines(root, "a/big.go", 520),
      writeLines(root, "a/huge.go", 800),
      writeLines(root, "a/ok.go", 120),
    ];

    expect(findOffenders(root, files).map((offender) => offender.path)).toEqual(["a/huge.go", "a/big.go"]);
  });

  test("the gate fails on a tracked offender and ignores an untracked file", () => {
    const root = initRepo();
    const tracked = writeLines(root, "apps/iroha-web/src/lib/tracked.ts", MAX_LINES + 1);
    stage(root, tracked);
    writeLines(root, "apps/iroha-web/src/lib/untracked.ts", 900);

    expect(main(root)).toBe(1);
    expect(findOffenders(root, [tracked])).toEqual([{ path: tracked, lines: MAX_LINES + 1 }]);
  });

  test("the gate passes when every tracked source file is within the limit", () => {
    const root = initRepo();
    stage(root, writeLines(root, "apps/iroha-web/src/lib/small.ts", MAX_LINES));
    stage(root, writeLines(root, "apps/iroha-web/src/lib/small.test.ts", 900));

    expect(main(root)).toBe(0);
  });
});
