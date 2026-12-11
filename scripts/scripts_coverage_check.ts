#!/usr/bin/env bun
/**
 * Run the scripts suite and enforce its measured line-coverage floor.
 *
 * bun's own coverageThreshold is not enforced in the pinned Bun (1.4.5), so the
 * floor documented in CONSTRAINTS.md is checked here from the text reporter.
 */

export const FLOOR_LINES = 66.77;
export const FLOOR_FUNCS = 70.39;

/** Read the `All files` row of bun's text coverage reporter. */
export function parseAllFiles(output: string): { funcs: number; lines: number } {
  for (const line of output.split("\n")) {
    const match = /^all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/i.exec(line.trim());
    if (match) {
      return { funcs: Number.parseFloat(match[1]), lines: Number.parseFloat(match[2]) };
    }
  }
  throw new Error("bun coverage output has no 'All files' row");
}

export async function main(
  argv: string[] = process.argv.slice(2),
  run: (cmd: string[]) => { exitCode: number; output: string } = (cmd) => {
    const result = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
    return { exitCode: result.exitCode, output: `${result.stdout.toString()}${result.stderr.toString()}` };
  },
): Promise<number> {
  let floorLines = FLOOR_LINES;
  let floorFuncs = FLOOR_FUNCS;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--floor" && argv[index + 1] !== undefined) {
      floorLines = Number.parseFloat(argv[index + 1]);
      floorFuncs = floorLines;
      index += 1;
    }
  }
  const result = run(["bun", "test", "scripts", "--coverage"]);
  process.stdout.write(result.output);
  if (result.exitCode !== 0) {
    console.error("scripts-test: the suite failed");
    return result.exitCode;
  }
  const coverage = parseAllFiles(result.output);
  const failures: string[] = [];
  if (coverage.lines < floorLines) {
    failures.push(`lines ${coverage.lines}% < ${floorLines}%`);
  }
  if (coverage.funcs < floorFuncs) {
    failures.push(`functions ${coverage.funcs}% < ${floorFuncs}%`);
  }
  if (failures.length > 0) {
    console.error(`scripts-test: scripts coverage below the CONSTRAINTS.md floor: ${failures.join(", ")}`);
    return 1;
  }
  console.log(`scripts coverage: lines ${coverage.lines}% functions ${coverage.funcs}% (floor ${floorLines}%/${floorFuncs}%)`);
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
