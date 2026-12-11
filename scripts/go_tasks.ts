#!/usr/bin/env bun
/**
 * Run a Go task across every module in the workspace.
 *
 * The module list comes from go.work's `use (...)` block, so a new module joins
 * fmt/vet/lint/test/build/coverage with no Makefile edit. Tools (go,
 * golangci-lint) come from mise; the Makefile wraps the call in the
 * mise-selected tool environment.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dir, "..");
export const GO_WORK = path.join(REPO_ROOT, "go.work");
export const MIN_GO_STATEMENT_COVERAGE = 30.84;

// task -> argv run with the module directory as cwd. "test" and "coverage" run
// through runCoverage (tests plus the statement floor).
export const TASKS: Record<string, string[]> = {
  fmt: ["golangci-lint", "fmt", "./..."],
  "fmt-check": ["golangci-lint", "fmt", "--diff", "./..."],
  vet: ["go", "vet", "./..."],
  lint: ["golangci-lint", "run", "./..."],
  test: [],
  build: ["go", "build", "./..."],
  // Needs DATABASE_URL naming a disposable database; see apps/iroha-runtime/testdb.
  "test-integration": ["go", "test", "-count=1", "-p", "1", "-tags=integration", "./..."],
  coverage: [],
};

/** Module directories (relative to the repo root) declared by a go.work file. */
export function discoverModules(goWork: string = GO_WORK): string[] {
  const modules: string[] = [];
  let inBlock = false;
  for (const raw of fs.readFileSync(goWork, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("//") || line === "") {
      continue;
    }
    if (line.startsWith("use (")) {
      inBlock = true;
      continue;
    }
    if (inBlock) {
      if (line === ")") {
        inBlock = false;
        continue;
      }
      modules.push(stripDotSlash(line));
    } else if (line.startsWith("use ")) {
      // Single-line form: `use ./apps/foo`.
      modules.push(stripDotSlash(line.slice("use ".length).trim()));
    }
  }
  return modules;
}

function stripDotSlash(value: string): string {
  return value.replace(/^\.?\//, "");
}

function spawn(cmd: string[], cwd: string): number {
  const [program, ...args] = cmd;
  return spawnSync(program, args, { cwd, stdio: "inherit" }).status ?? 1;
}

interface ModuleCoverage {
  module: string;
  covered: number;
  total: number;
}

export function countStatements(profile: string): { covered: number; total: number } {
  let covered = 0;
  let total = 0;
  for (const line of fs.readFileSync(profile, "utf8").split(/\r?\n/)) {
    const fields = line.split(/\s+/);
    if (fields.length !== 3 || fields[0] === "mode:") {
      continue;
    }
    const statements = Number.parseInt(fields[1], 10);
    const count = Number.parseInt(fields[2], 10);
    total += statements;
    if (count) {
      covered += statements;
    }
  }
  return { covered, total };
}

/** Run Go tests with coverage and enforce the statement-weighted baseline. */
export function runCoverage(modules: string[], root: string = REPO_ROOT): number {
  const outputDir = path.join(root, "dist", "coverage", "go");
  fs.mkdirSync(outputDir, { recursive: true });
  const results: ModuleCoverage[] = [];
  for (const module of modules) {
    const profile = path.join(outputDir, `${module.replaceAll("/", "_")}.cover.out`);
    const code = spawn(
      ["go", "test", `-coverprofile=${profile}`, "./..."],
      path.join(root, module),
    );
    if (code !== 0) {
      console.error(`go_tasks: coverage failed in ${module} (exit ${code})`);
      return code;
    }
    const { covered, total } = countStatements(profile);
    results.push({ module, covered, total });
    const percent = total ? (covered * 100) / total : 0;
    console.log(`${module}: ${covered}/${total} statements (${percent.toFixed(2)}%)`);
  }

  const covered = results.reduce((sum, row) => sum + row.covered, 0);
  const total = results.reduce((sum, row) => sum + row.total, 0);
  const percent = total ? (covered * 100) / total : 0;
  console.log(`Go aggregate: ${covered}/${total} statements (${percent.toFixed(2)}%)`);
  if (percent < MIN_GO_STATEMENT_COVERAGE) {
    console.error(
      `Go statement coverage ${percent.toFixed(2)}% is below the ` +
        `${MIN_GO_STATEMENT_COVERAGE.toFixed(2)}% floor`,
    );
    return 1;
  }
  return 0;
}

export function runTask(
  task: string,
  modules: string[],
  root: string = REPO_ROOT,
  runModule: typeof spawn = spawn,
): number {
  if (task === "test" || task === "coverage") {
    return runCoverage(modules, root);
  }
  for (const module of modules) {
    const code = runModule(TASKS[task], path.join(root, module));
    if (code !== 0) {
      const hint = task === "fmt-check" ? " (run: make fmt)" : "";
      console.error(`go_tasks: ${task} failed in ${module} (exit ${code})${hint}`);
      return code;
    }
  }
  return 0;
}

export function main(
  argv: string[] = process.argv.slice(2),
  root: string = REPO_ROOT,
): number {
  const [task] = argv;
  if (argv.length !== 1 || task === undefined || !(task in TASKS)) {
    console.error(`usage: bun scripts/go_tasks.ts {${Object.keys(TASKS).sort().join("|")}}`);
    return 2;
  }
  const goWork = path.join(root, "go.work");
  const modules = discoverModules(goWork);
  if (modules.length === 0) {
    console.error(`go_tasks: no modules found in ${goWork}`);
    return 1;
  }
  return runTask(task, modules, root);
}

if (import.meta.main) {
  process.exit(main());
}
