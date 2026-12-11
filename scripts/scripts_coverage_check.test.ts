import { describe, expect, test } from "bun:test";

import { parseAllFiles } from "./scripts_coverage_check.ts";

const REPORT = `---------------------------------|---------|---------|-------------------
File                             | % Funcs | % Lines | Uncovered Line #s
---------------------------------|---------|---------|-------------------
 all files                       |   72.28 |   70.17 |
---------------------------------|---------|---------|-------------------
 Ran 113 tests across 13 files.
`;

describe("scripts_coverage_check", () => {
  test("reads the All files row", () => {
    expect(parseAllFiles(REPORT)).toEqual({ funcs: 72.28, lines: 70.17 });
  });

  test("fails closed without an All files row", () => {
    expect(() => parseAllFiles("Ran 1 test")).toThrow(/All files/);
  });
});
