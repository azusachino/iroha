#!/usr/bin/env bun
/** Rebuild changed application services in the Podman Compose stack. */

import fs from "node:fs";
import path from "node:path";

import {
  APP_COMPOSE_FILE,
  COMPOSE_FILE,
  ROOT,
  type Deps,
  composeArgv,
  ensureMachine,
  realDeps,
} from "./dev_stack.ts";

export const GO_ROOTS = [path.join(ROOT, "apps")];
export const WEB_ROOTS = ["apps/iroha-web", "packages/iroha-shared"].map((dir) => path.join(ROOT, dir));
export const WORKSPACE_FILES = ["package.json", "bun.lock"].map((file) => path.join(ROOT, file));

const WEB_EXTENSIONS = new Set([".svelte", ".ts", ".css"]);
const IGNORED_DIRECTORIES = new Set(["node_modules", ".svelte-kit", "build"]);

function walk(root: string, include: (file: string) => boolean): string[] {
  const found: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORIES.has(entry.name)) {
        found.push(...walk(absolute, include));
      }
    } else if (entry.isFile() && include(absolute)) {
      found.push(absolute);
    }
  }
  return found;
}

export interface SnapshotOptions {
  goRoots?: string[];
  webRoots?: string[];
  workspaceFiles?: string[];
  composeFiles?: string[];
}

/** Modification times of every source file the dev stack can rebuild from. */
export function snapshot(options: SnapshotOptions = {}): Map<string, number> {
  const goRoots = options.goRoots ?? GO_ROOTS;
  const webRoots = options.webRoots ?? WEB_ROOTS;
  const workspaceFiles = options.workspaceFiles ?? WORKSPACE_FILES;
  const composeFiles = options.composeFiles ?? [COMPOSE_FILE, APP_COMPOSE_FILE];

  const files = new Set<string>();
  for (const root of goRoots) {
    for (const file of walk(root, (candidate) => candidate.endsWith(".go"))) {
      if (!file.includes("/iroha-web/")) {
        files.add(file);
      }
    }
  }
  for (const root of webRoots) {
    for (const file of walk(
      root,
      (candidate) =>
        WEB_EXTENSIONS.has(path.extname(candidate)) || path.basename(candidate) === "package.json",
    )) {
      files.add(file);
    }
  }
  for (const file of [...workspaceFiles, ...composeFiles]) {
    files.add(file);
  }

  const mtimes = new Map<string, number>();
  for (const file of files) {
    try {
      mtimes.set(file, fs.statSync(file).mtimeMs);
    } catch {
      // A file removed between listing and statting is not part of the snapshot.
    }
  }
  return mtimes;
}

export function changedServices(
  before: Map<string, number>,
  after: Map<string, number>,
): string[] {
  const changed = new Set<string>();
  for (const [file, mtime] of after) {
    if (before.get(file) !== mtime) {
      changed.add(file);
    }
  }
  for (const file of before.keys()) {
    if (!after.has(file)) {
      changed.add(file);
    }
  }
  if (changed.size === 0) {
    return [];
  }

  const isFrontend = (file: string): boolean =>
    WORKSPACE_FILES.includes(file) || WEB_ROOTS.some((root) => file.startsWith(`${root}${path.sep}`));
  const frontend = [...changed].filter(isFrontend);
  const services = new Set<string>();
  if (frontend.length < changed.size) {
    services.add("server");
    services.add("job");
  }
  if (frontend.length > 0 || changed.has(APP_COMPOSE_FILE)) {
    services.add("web");
  }
  return [...services].sort();
}

function rebuild(services: string[], deps: Deps): number {
  return deps.run(composeArgv(["up", "--build", "-d", ...services]));
}

export function parseInterval(argv: string[]): number {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--interval-s" && index + 1 < argv.length) {
      return Number.parseFloat(argv[index + 1]);
    }
    if (arg.startsWith("--interval-s=")) {
      return Number.parseFloat(arg.slice("--interval-s=".length));
    }
  }
  return 1.0;
}

export async function watch(
  intervalS: number,
  deps: Deps = realDeps,
): Promise<number> {
  let previous = snapshot();
  console.log("watching Podman Compose services; press Ctrl-C to stop");
  for (;;) {
    await Bun.sleep(Math.round(intervalS * 1000));
    const current = snapshot();
    const services = changedServices(previous, current);
    previous = current;
    if (services.length > 0 && rebuild(services, deps) !== 0) {
      return 1;
    }
  }
}

export async function main(
  argv: string[] = process.argv.slice(2),
  deps: Deps = realDeps,
): Promise<number> {
  const intervalS = parseInterval(argv);
  if (!Number.isFinite(intervalS) || intervalS <= 0) {
    console.error("usage: bun scripts/dev_watch.ts [--interval-s SECONDS]");
    return 2;
  }
  ensureMachine(deps);
  return watch(intervalS, deps);
}

if (import.meta.main) {
  process.exit(await main());
}
