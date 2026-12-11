import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { GO_WORK, REPO_ROOT, countStatements, discoverModules } from "./go_tasks.ts";

function writeGoWork(text: string): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "go-work-"));
  const file = path.join(directory, "go.work");
  fs.writeFileSync(file, text);
  return file;
}

describe("go_tasks.discoverModules", () => {
  test("parses a use block", () => {
    const work = writeGoWork("go 1.27\n\nuse (\n\t./apps/iroha-core\n\t./apps/iroha-server\n)\n");
    expect(discoverModules(work)).toEqual(["apps/iroha-core", "apps/iroha-server"]);
  });

  test("parses a single-line use", () => {
    expect(discoverModules(writeGoWork("go 1.27\n\nuse ./apps/iroha-core\n"))).toEqual([
      "apps/iroha-core",
    ]);
  });

  test("ignores comments and blank lines", () => {
    const work = writeGoWork("go 1.27\n\nuse (\n\t// a note\n\n\t./apps/iroha-job\n)\n");
    expect(discoverModules(work)).toEqual(["apps/iroha-job"]);
  });

  test("the real go.work matches the workspace", () => {
    const modules = discoverModules(GO_WORK);
    expect(modules).toContain("apps/iroha-server");
    for (const module of modules) {
      expect(fs.existsSync(path.join(REPO_ROOT, module, "go.mod"))).toBe(true);
    }
  });
});

describe("go_tasks.countStatements", () => {
  test("skips the mode header and sums statement counts", () => {
    const profile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cover-")), "one.cover.out");
    fs.writeFileSync(profile, "mode: set\na/b.go:1.1,2.2 3 1\na/c.go:5.1,6.2 4 0\n");
    expect(countStatements(profile)).toEqual({ covered: 3, total: 7 });
  });
});
