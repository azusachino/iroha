#!/usr/bin/env bun
/** Content-keyed local checks; never used by full acceptance gates. */

import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "..");
export const GROUPS: Record<string, string[]> = {
  go: ["fmt-check", "vet", "lint", "test", "contract-check"],
  scripts: ["scripts-test"],
  contracts: ["theme-boundary-check", "responsive-check", "motion-tokens-check"],
  web: ["web-fmt-check", "web-check", "web-test"],
};
// Only tools this checkout's .mise.toml manages: verifyTools fails closed on
// anything else, so a retired tool must be removed here as well as from mise.
export const TOOLS: Record<string, [string[], RegExp]> = {
  go: [["go", "version"], /go version go(\d+\.\d+\.\d+)/],
  bun: [["bun", "--version"], /^(\d+\.\d+\.\d+)/],
  "golangci-lint": [["golangci-lint", "--version"], /version (\d+\.\d+\.\d+)/],
};
export const USAGE = `usage: bun scripts/local_checks.ts [--force] [--groups group ...]
groups: ${Object.keys(GROUPS).join(", ")}`;

// Terminal/session metadata cannot affect these commands; all other environment
// values participate, including PATH, Go flags, timezone and frontend variables.
const DISPLAY_ENV = new Set(["PWD", "OLDPWD", "SHLVL", "_", "TERM", "TERM_PROGRAM", "TERM_PROGRAM_VERSION"]);
// Never pass outer make control flags/selector variables into the fixed group commands.
const MAKE_ENV = new Set(["MAKEFLAGS", "MAKELEVEL", "MAKEOVERRIDES", "MFLAGS", "ARGS"]);
const IGNORED_PREFIXES = ["__MISE_", "REX_", "PI_"];

export type Environment = Record<string, string | undefined>;

export function childEnvironment(environment: Environment): Record<string, string> {
  const child: Record<string, string> = {};
  for (const [key, value] of Object.entries(environment)) {
    if (!MAKE_ENV.has(key) && value !== undefined) {
      child[key] = value;
    }
  }
  return child;
}

export function environmentKey(environment: Environment): string {
  const participating: Record<string, string> = {};
  for (const [key, value] of Object.entries(childEnvironment(environment))) {
    if (!DISPLAY_ENV.has(key) && !IGNORED_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      participating[key] = value;
    }
  }
  return sha256(JSON.stringify(sortKeys(participating)));
}

function sortKeys(value: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)));
}

function sha256(data: string | Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

function output(cmd: string[], cwd = ROOT): string {
  const result = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) {
    throw new Error(`${cmd.join(" ")} failed (exit ${result.exitCode})`);
  }
  return result.stdout.toString().trim();
}

export interface ToolCheck {
  output: (cmd: string[]) => string;
  which: (name: string) => string | undefined;
}

export const realToolCheck: ToolCheck = {
  output: (cmd) => output(cmd),
  which: (name) => Bun.which(name, { PATH: process.env.PATH ?? "" }) ?? undefined,
};

export function verifyTools(
  root: string = ROOT,
  deps: ToolCheck = realToolCheck,
): Record<string, string> {
  const config = Bun.TOML.parse(fs.readFileSync(path.join(root, ".mise.toml"), "utf8")) as {
    tools?: Record<string, string>;
  };
  const tools = config.tools ?? {};
  const identities: Record<string, string> = {};
  for (const [name, [command, pattern]] of Object.entries(TOOLS)) {
    const executable = deps.which(command[0]);
    if (!executable) {
      throw new Error(`${name} missing: run make local-check (mise environment)`);
    }
    if (!(name in tools)) {
      throw new Error(`${name} is not managed in .mise.toml`);
    }
    const selected = deps.output(["mise", "which", command[0]]);
    if (fs.realpathSync(executable) !== fs.realpathSync(selected)) {
      throw new Error(`${name} is not the mise-selected executable; use make local-check`);
    }
    const match = pattern.exec(deps.output(command));
    if (!match) {
      throw new Error(`${name} version is unrecognizable; use make local-check`);
    }
    const selector = tools[name].replace(/^v/, "");
    if (selector !== "latest" && selector !== "lts" && !(match[1] === selector || match[1].startsWith(`${selector}.`))) {
      throw new Error(`${name} does not match pin ${selector}; use make local-check`);
    }
    identities[name] = `${fs.realpathSync(executable)}:${match[1]}`;
  }
  // Host executable changes invalidate hits too.
  const make = deps.which("make");
  identities.make = make ? `${fs.realpathSync(make)}:${deps.output(["make", "--version"])}` : "missing";
  return identities;
}

export function groupsFor(filePath: string): Set<string> {
  if (filePath.startsWith("apps/iroha-web/") || filePath.startsWith("packages/")) {
    return new Set(["web", "contracts"]);
  }
  if (filePath.startsWith("apps/") || filePath.startsWith("go.work")) {
    return new Set(["go"]);
  }
  // Unknown/root/docs inputs fail closed, not a guessed independent module;
  // scripts/ includes runners and checkers, so it is deliberately conservative.
  return new Set(Object.keys(GROUPS));
}

function digestPath(target: string, root: string, parents: Set<string>): Buffer {
  const resolved = path.resolve(target);
  const relative = path.relative(path.resolve(root), resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`source symlink escapes checkout: ${target}`);
  }
  if (parents.has(resolved)) {
    throw new Error(`source symlink cycle: ${target}`);
  }
  if (!fs.existsSync(target)) {
    return Buffer.from("deleted");
  }
  const digest = new Bun.CryptoHasher("sha256");
  if (fs.lstatSync(target).isSymbolicLink()) {
    digest.update(fs.readlinkSync(target));
  }
  if (fs.statSync(target).isDirectory()) {
    for (const child of fs.readdirSync(target).sort()) {
      digest.update(`${child}\0`);
      digest.update(digestPath(path.join(target, child), root, new Set([...parents, resolved])));
    }
  } else {
    digest.update(fs.readFileSync(target));
  }
  return Buffer.from(digest.digest());
}

export function snapshot(root: string = ROOT): Map<string, Buffer> {
  const listed = output(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], root)
    .split("\0")
    .filter(Boolean);
  // Vite/SvelteKit load ignored local dotenv files too. Hash their bytes without
  // retaining contents in records or logs.
  for (const pattern of [".env*", "apps/*/.env*", "packages/*/.env*"]) {
    for (const match of new Bun.Glob(pattern).scanSync({ cwd: root })) {
      if (fs.statSync(path.join(root, match)).isFile()) {
        listed.push(match);
      }
    }
  }
  const files = new Map<string, Buffer>();
  for (const name of [...new Set(listed)].sort()) {
    files.set(name, digestPath(path.join(root, name), root, new Set()));
  }
  return files;
}

export function fingerprint(
  group: string,
  files: Map<string, Buffer>,
  identity: Record<string, string>,
): string {
  const digest = new Bun.CryptoHasher("sha256").update(JSON.stringify(sortKeys(identity)));
  digest.update(JSON.stringify(GROUPS[group]));
  for (const [name, content] of [...files].sort(([left], [right]) => (left < right ? -1 : 1))) {
    if (groupsFor(name).has(group)) {
      digest.update(`${name}\0`);
      digest.update(content);
    }
  }
  return digest.digest("hex");
}

export function runCached(
  group: string,
  identity: Record<string, string>,
  force = false,
  root: string = ROOT,
  run: (cmd: string[], env: Record<string, string>) => number = (cmd, env) =>
    Bun.spawnSync(cmd, { cwd: root, env, stdout: "inherit", stderr: "inherit" }).exitCode,
): number {
  const cache = path.join(root, ".cache", "local-checks");
  fs.mkdirSync(cache, { recursive: true });
  const record = path.join(cache, `${group}.json`);
  const key = fingerprint(group, snapshot(root), identity);
  let previous: { key?: string } = {};
  try {
    previous = JSON.parse(fs.readFileSync(record, "utf8")) as { key?: string };
  } catch {
    previous = {};
  }
  if (!force && previous.key === key) {
    console.log(`HIT  ${group} (${GROUPS[group].join(", ")})`);
    return 0;
  }
  // Remove the earlier success before attempting a check (including interruption).
  fs.rmSync(record, { force: true });
  console.log(`RUN  ${group} (${GROUPS[group].join(", ")})`);
  const started = Date.now();
  const code = run(["make", "TOOL_ENV=", ...GROUPS[group]], childEnvironment(process.env));
  if (code !== 0) {
    return code;
  }
  if (fingerprint(group, snapshot(root), identity) !== key) {
    throw new Error(`${group} inputs changed during checks; result not cached`);
  }
  const temporary = record.replace(/\.json$/, ".tmp");
  fs.writeFileSync(temporary, JSON.stringify({ key, seconds: (Date.now() - started) / 1000 }));
  fs.renameSync(temporary, record);
  return 0;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let force = false;
  let groups = Object.keys(GROUPS);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      console.log(USAGE);
      return 0;
    }
    if (arg === "--force") {
      force = true;
    } else if (arg === "--groups") {
      groups = [];
      while (argv[index + 1] && !argv[index + 1].startsWith("--")) {
        groups.push(argv[index + 1]);
        index += 1;
      }
      const unknown = groups.filter((group) => !(group in GROUPS));
      if (unknown.length > 0) {
        console.error(`local-check: unknown group ${unknown.join(", ")}`);
        return 2;
      }
    } else {
      console.error(`local-check: unknown argument ${arg}`);
      return 2;
    }
  }
  if (process.env.CI) {
    console.error("local-check is unavailable in CI; use make check / make validate");
    return 1;
  }
  try {
    const identity = verifyTools();
    identity.bun ??= "";
    identity.platform = `${process.platform} ${process.arch}`;
    identity.environment = environmentKey(process.env);
    const environment = childEnvironment(process.env);
    const invoke = (target: string): void => {
      const code = Bun.spawnSync(["make", "TOOL_ENV=", target], {
        cwd: ROOT,
        env: environment,
        stdout: "inherit",
        stderr: "inherit",
      }).exitCode;
      if (code !== 0) {
        throw new Error(`make ${target} failed (exit ${code})`);
      }
    };
    // Restore dependencies even on hits; no install-result cache is invented.
    invoke("frontend-install");
    // This diff-sensitive guard must always run, including on all-cache-hit runs.
    invoke("quality-floor-check");
    for (const group of groups) {
      const code = runCached(group, identity, force);
      if (code) {
        return code;
      }
    }
    return 0;
  } catch (error) {
    console.error(`local-check: ${(error as Error).message}`);
    return 1;
  }
}

if (import.meta.main) {
  process.exit(await main());
}
