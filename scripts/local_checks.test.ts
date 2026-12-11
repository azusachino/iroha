import { beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  GROUPS,
  type ToolCheck,
  childEnvironment,
  environmentKey,
  fingerprint,
  groupsFor,
  main,
  runCached,
  snapshot,
  verifyTools,
} from "./local_checks.ts";

const MISE = `[tools]\ngo = "1.27"\nbun = "1.4"\ngolangci-lint = "2.15"\n`;

let root = "";

function write(relative: string, content: string): void {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function git(...args: string[]): void {
  Bun.spawnSync(["git", "-C", root, ...args], { stdout: "pipe", stderr: "pipe" });
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "local-checks-"));
  write(".mise.toml", MISE);
  write("apps/iroha-server/main.go", "package main\n");
  write("apps/iroha-web/src/app.ts", "export {};\n");
  write("scripts/one.ts", "export {};\n");
  write(".gitignore", ".cache\nnode_modules\n");
  git("init", "--quiet");
  git("add", ".");
});

function fakeRun(sequence: number[] = []): { calls: string[][]; run: (cmd: string[]) => number } {
  const calls: string[][] = [];
  return {
    calls,
    run: (cmd: string[]) => {
      calls.push(cmd);
      return sequence.shift() ?? 0;
    },
  };
}

function identity(environment: Record<string, string> = {}): Record<string, string> {
  return { bun: "bun:/1.4.5", environment: environmentKey(environment) };
}

describe("local_checks fingerprints", () => {
  test("boundaries invalidate dependents", () => {
    const before = snapshot(root);
    const base = fingerprint("web", before, identity());
    const goBefore = fingerprint("go", before, identity());
    write("apps/iroha-web/src/app.ts", "export const a = 1;\n");
    const after = snapshot(root);
    expect(fingerprint("web", after, identity())).not.toBe(base);
    expect(fingerprint("go", after, identity())).toBe(goBefore);
    expect(groupsFor("scripts/one.ts")).toEqual(new Set(Object.keys(GROUPS)));
    expect(groupsFor("packages/iroha-shared/src/x.ts")).toEqual(new Set(["web", "contracts"]));
    expect(groupsFor("docs/x.md")).toEqual(new Set(Object.keys(GROUPS)));
  });

  test("make selectors and display-only variables do not poison the key", () => {
    const environment = { PATH: "/bin", MAKEFLAGS: "-j4", ARGS: "--force", PWD: "/x", __MISE_X: "1" };
    expect(childEnvironment(environment)).toEqual({ PATH: "/bin", PWD: "/x", __MISE_X: "1" });
    expect(environmentKey(environment)).toBe(environmentKey({ PATH: "/bin", TERM: "xterm" }));
    expect(environmentKey(environment)).not.toBe(environmentKey({ PATH: "/usr/bin" }));
  });

  test("snapshot includes untracked, deleted and symlink targets", () => {
    write("apps/iroha-web/src/new.ts", "export const b = 2;\n");
    fs.symlinkSync(path.join(root, "apps/iroha-server/main.go"), path.join(root, "link.go"));
    const files = snapshot(root);
    expect(files.has("apps/iroha-web/src/new.ts")).toBe(true);
    // A symlink's digest covers its target, so a target edit has to show up.
    const linked = files.get("link.go") as Buffer;
    write("apps/iroha-server/main.go", "package main // edited\n");
    expect((snapshot(root).get("link.go") as Buffer).equals(linked)).toBe(false);
    fs.rmSync(path.join(root, "apps/iroha-server/main.go"));
    expect(snapshot(root).get("apps/iroha-server/main.go")?.toString()).toBe("deleted");
  });
});

describe("local_checks.runCached", () => {
  test("hit, force, failure and changed inputs", () => {
    const recorder = fakeRun();
    expect(runCached("go", identity(), false, root, recorder.run)).toBe(0);
    expect(recorder.calls[0]).toEqual(["make", "TOOL_ENV=", ...GROUPS.go]);
    expect(runCached("go", identity(), false, root, recorder.run)).toBe(0);
    expect(recorder.calls).toHaveLength(1);
    expect(runCached("go", identity(), true, root, recorder.run)).toBe(0);
    expect(recorder.calls).toHaveLength(2);

    write("apps/iroha-server/main.go", "package main // changed\n");
    const failing = fakeRun([1]);
    expect(runCached("go", identity(), false, root, failing.run)).toBe(1);
    expect(fs.existsSync(path.join(root, ".cache", "local-checks", "go.json"))).toBe(false);
  });

  test("a corrupt record runs again", () => {
    fs.mkdirSync(path.join(root, ".cache", "local-checks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".cache", "local-checks", "go.json"), "not json");
    const recorder = fakeRun();
    expect(runCached("go", identity(), false, root, recorder.run)).toBe(0);
    expect(recorder.calls).toHaveLength(1);
  });
});

describe("local_checks.verifyTools", () => {
  function toolCheck(versions: Record<string, string>): ToolCheck {
    const binaries = path.join(root, "bin");
    fs.mkdirSync(binaries, { recursive: true });
    for (const name of ["go", "bun", "golangci-lint", "make"]) {
      fs.writeFileSync(path.join(binaries, name), "#!/bin/sh\n");
    }
    return {
      which: (name) => (name in versions ? path.join(binaries, name) : undefined),
      output: (cmd) => {
        if (cmd[0] === "mise") {
          return path.join(binaries, cmd[2]);
        }
        if (cmd[0] === "go") {
          return "go version go1.27.1 darwin/arm64";
        }
        if (cmd[0] === "golangci-lint") {
          return "golangci-lint has version 2.15.0 built with go1.27";
        }
        if (cmd[0] === "make") {
          return "GNU Make 4.4";
        }
        return versions[cmd[0]] ?? "";
      },
    };
  }

  test("matching tools allow execution", () => {
    const identities = verifyTools(
      root,
      toolCheck({ go: "1", bun: "1.4.5", "golangci-lint": "1", make: "1" }),
    );
    expect(identities.go).toContain("1.27.1");
    expect(identities.make).toContain("GNU Make 4.4");
  });

  test("version mismatch and missing tool fail closed", () => {
    expect(() =>
      verifyTools(root, toolCheck({ go: "1", bun: "1.9.9", "golangci-lint": "1" })),
    ).toThrow(/does not match pin 1.4/);
    expect(() => verifyTools(root, toolCheck({ go: "1", "golangci-lint": "1" }))).toThrow(
      /bun missing/,
    );
  });

  test("an unmanaged executable and an unrecognizable version fail closed", () => {
    const versions = { go: "1", bun: "1.4.5", "golangci-lint": "1" };
    fs.writeFileSync(path.join(root, ".mise.toml"), '[tools]\ngo = "1.27"\nbun = "1.4"\n');
    expect(() => verifyTools(root, toolCheck(versions))).toThrow(/not managed/);
    fs.writeFileSync(path.join(root, ".mise.toml"), MISE);
    expect(() => verifyTools(root, toolCheck({ ...versions, bun: "garbage" }))).toThrow(
      /unrecognizable/,
    );
  });
});

describe("local_checks.main", () => {
  test("--help prints usage and a bad selector fails closed", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const [log, error] = [console.log, console.error];
    console.log = (message: string) => out.push(String(message));
    console.error = (message: string) => err.push(String(message));
    try {
      expect(await main(["--help"])).toBe(0);
      expect(await main(["-h"])).toBe(0);
      expect(await main(["--nope"])).toBe(2);
      expect(await main(["--groups", "web", "nope"])).toBe(2);
    } finally {
      console.log = log;
      console.error = error;
    }
    expect(out.join("\n")).toContain("usage: bun scripts/local_checks.ts");
    expect(err.join("\n")).toContain("unknown group nope");
    expect(err.join("\n")).toContain("unknown argument --nope");
  });
});
