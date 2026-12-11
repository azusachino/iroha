import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  REVISION_LABEL,
  type CheckDeps,
  git,
  main,
  verifyImage,
  verifySource,
} from "./release_source_check.ts";

function realGit(root: string, ...args: string[]): string {
  return git(root, args);
}

let root = "";

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "release-source-"));
  realGit(root, "init", "--quiet");
  realGit(root, "config", "user.name", "Synthetic fixture");
  realGit(root, "config", "user.email", "fixture@example.invalid");
  realGit(root, "config", "tag.gpgSign", "false");
  realGit(root, "config", "commit.gpgSign", "false");
  fs.writeFileSync(path.join(root, "source.txt"), "synthetic source\n");
  realGit(root, "add", "source.txt");
  realGit(root, "commit", "--quiet", "-m", "synthetic");
  realGit(root, "tag", "-a", "candidate", "-m", "synthetic annotated candidate");
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function fakeOutput(replies: Record<string, string>): CheckDeps {
  return {
    output: (cmd: string[]) => {
      const key = cmd.join(" ");
      if (key in replies) {
        return replies[key];
      }
      throw new Error(`unexpected command: ${key}`);
    },
  };
}

describe("release_source_check.verifySource", () => {
  test("accepts a clean annotated tag and a frozen tag object", () => {
    const identity = verifySource(root, "candidate");
    expect(identity.revision).toBe(realGit(root, "rev-parse", "HEAD"));
    expect(verifySource(root, "candidate", identity.revision, identity.tag_object)).toEqual(identity);
  });

  test("rejects a dirty tracked source", () => {
    fs.writeFileSync(path.join(root, "source.txt"), "changed");
    expect(() => verifySource(root, "candidate")).toThrow(/dirty/);
  });

  test("rejects an untracked source", () => {
    fs.writeFileSync(path.join(root, "extra.txt"), "untracked");
    expect(() => verifySource(root, "candidate")).toThrow(/dirty/);
  });

  test("rejects a lightweight tag", () => {
    realGit(root, "tag", "lightweight");
    expect(() => verifySource(root, "lightweight")).toThrow(/annotated/);
  });

  test("rejects a tag that does not identify HEAD", () => {
    fs.writeFileSync(path.join(root, "source.txt"), "next");
    realGit(root, "commit", "--quiet", "-am", "next");
    expect(() => verifySource(root, "candidate")).toThrow(/HEAD/);
  });

  test("rejects a replaced annotation against a frozen tag object", () => {
    const identity = verifySource(root, "candidate");
    realGit(root, "tag", "-f", "-a", "candidate", "-m", "changed annotation");
    expect(() => verifySource(root, "candidate", identity.revision, identity.tag_object)).toThrow(
      /object changed/,
    );
  });

  test("rejects a wrong expected revision", () => {
    expect(() => verifySource(root, "candidate", "0".repeat(40))).toThrow(/revision changed/);
  });

  test("fails on a missing tag", () => {
    expect(() => verifySource(root, "missing")).toThrow();
  });
});

describe("release_source_check.verifyImage", () => {
  test("rejects missing and wrong OCI revisions", () => {
    for (const labels of [{}, { [REVISION_LABEL]: "wrong" }]) {
      const deps = fakeOutput({
        "podman image inspect synthetic": JSON.stringify([{ Config: { Labels: labels } }]),
      });
      expect(() => verifyImage("synthetic", "source", deps)).toThrow(/OCI revision/);
    }
  });

  test("accepts a matching OCI revision", () => {
    const deps = fakeOutput({
      "podman image inspect synthetic": JSON.stringify([
        { Config: { Labels: { [REVISION_LABEL]: "source" } } },
      ]),
    });
    expect(() => verifyImage("synthetic", "source", deps)).not.toThrow();
  });
});

describe("release_source_check.main", () => {
  test("reports a missing tool and a malformed inspection without a traceback", () => {
    const missing: CheckDeps = {
      output: () => {
        throw new Error("podman missing");
      },
    };
    const malformed = fakeOutput({ "podman image inspect synthetic": "[3]" });
    for (const deps of [missing, malformed]) {
      const errors: string[] = [];
      const original = console.error;
      console.error = (message: string) => errors.push(String(message));
      try {
        expect(main(["--tag", "candidate", "--image", "synthetic", "--root", root], deps)).toBe(1);
      } finally {
        console.error = original;
      }
      expect(errors.join("\n")).toContain("release identity check failed");
    }
  });

  test("prints the sorted identity for a clean candidate", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (message: string) => lines.push(String(message));
    try {
      expect(main(["--tag", "candidate", "--root", root])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(Object.keys(JSON.parse(lines[0]))).toEqual(["revision", "tag", "tag_object", "tree"]);
  });

  test("--help prints the usage and exits 0", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (message: string) => lines.push(String(message));
    try {
      expect(main(["--help"])).toBe(0);
      expect(main(["-h"])).toBe(0);
      expect(main(["--tag", "candidate", "--help", "--root", root])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(lines[0]).toContain("usage: bun scripts/release_source_check.ts --tag TAG");
  });
});
