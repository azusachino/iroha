#!/usr/bin/env bun
/** Read-only prospective release identity checks; never creates tags or publishes images. */

import path from "node:path";

export const REVISION_LABEL = "org.opencontainers.image.revision";

export interface ReleaseIdentity {
  tag: string;
  revision: string;
  tag_object: string;
  tree: string;
}

export interface CheckDeps {
  /** Run a command and return its trimmed stdout; throw on a non-zero exit. */
  output: (cmd: string[]) => string;
}

function spawnOutput(cmd: string[]): string {
  const result = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) {
    throw new Error(`command failed (exit ${result.exitCode}): ${cmd.join(" ")}`);
  }
  return result.stdout.toString();
}

export const realDeps: CheckDeps = { output: spawnOutput };

export function git(root: string, args: string[], deps: CheckDeps = realDeps): string {
  return deps.output(["git", "-C", root, ...args]).trim();
}

export function verifySource(
  root: string,
  tag: string,
  expectedRevision?: string,
  expectedTagObject?: string,
  deps: CheckDeps = realDeps,
): ReleaseIdentity {
  if (git(root, ["status", "--porcelain"], deps)) {
    throw new Error("release source is dirty, including untracked files");
  }
  const ref = `refs/tags/${tag}`;
  deps.output(["git", "check-ref-format", ref]);
  if (git(root, ["cat-file", "-t", ref], deps) !== "tag") {
    throw new Error("release tag must be annotated");
  }
  const revision = git(root, ["rev-parse", `${ref}^{commit}`], deps);
  if (revision !== git(root, ["rev-parse", "HEAD"], deps)) {
    throw new Error("release tag does not identify HEAD");
  }
  if (expectedRevision !== undefined && revision !== expectedRevision) {
    throw new Error("release source revision changed");
  }
  const tagObject = git(root, ["rev-parse", ref], deps);
  if (expectedTagObject !== undefined && tagObject !== expectedTagObject) {
    throw new Error("annotated tag object changed");
  }
  return {
    tag,
    revision,
    tag_object: tagObject,
    tree: git(root, ["rev-parse", "HEAD^{tree}"], deps),
  };
}

export function verifyImage(image: string, revision: string, deps: CheckDeps = realDeps): void {
  const inspected = JSON.parse(deps.output(["podman", "image", "inspect", image])) as Array<{
    Config?: { Labels?: Record<string, string> };
  }>;
  const labels = inspected[0]?.Config?.Labels ?? {};
  if (labels[REVISION_LABEL] !== revision) {
    throw new Error("OCI revision does not identify the checked release source");
  }
}

interface Options {
  root: string;
  tag: string;
  expectedRevision?: string;
  expectedTagObject?: string;
  image?: string;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    root: path.resolve(import.meta.dir, ".."),
    tag: "",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    const take = (): string => {
      index += 1;
      if (value === undefined) {
        throw new Error(`${arg} requires a value`);
      }
      return value;
    };
    if (arg === "--root") {
      options.root = take();
    } else if (arg === "--tag") {
      options.tag = take();
    } else if (arg === "--expected-revision") {
      options.expectedRevision = take();
    } else if (arg === "--expected-tag-object") {
      options.expectedTagObject = take();
    } else if (arg === "--image") {
      options.image = take();
    } else if (arg === "-h" || arg === "--help") {
      throw new Error("usage: bun scripts/release_source_check.ts --tag TAG [--image IMAGE]");
    }
  }
  if (!options.tag) {
    throw new Error("usage: bun scripts/release_source_check.ts --tag TAG [--image IMAGE]");
  }
  return options;
}

export function main(argv: string[] = process.argv.slice(2), deps: CheckDeps = realDeps): number {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`release identity check failed: ${(error as Error).message}`);
    return 1;
  }
  try {
    const identity = verifySource(
      options.root,
      options.tag,
      options.expectedRevision,
      options.expectedTagObject,
      deps,
    );
    if (options.image) {
      verifyImage(options.image, identity.revision, deps);
    }
    const sorted = Object.fromEntries(
      Object.entries(identity).sort(([left], [right]) => left.localeCompare(right)),
    );
    console.log(JSON.stringify(sorted));
    return 0;
  } catch (error) {
    console.error(`release identity check failed: ${(error as Error).message}`);
    return 1;
  }
}

if (import.meta.main) {
  process.exit(main());
}
