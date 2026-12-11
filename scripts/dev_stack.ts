#!/usr/bin/env bun
/**
 * Manage the local Podman Compose dev stack and build/import k3s images.
 *
 * One container runtime is resolved once (IROHA_CONTAINER, PODMAN, podman on
 * PATH, then colima nerdctl) and every command is derived from it, because the
 * colima/nerdctl argv differs from podman's by a `--` separator and a tty flag.
 */

import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "..");
export const COMPOSE_FILE = path.join(ROOT, "ops", "local-dev", "compose.yaml");
export const APP_COMPOSE_FILE = path.join(ROOT, "ops", "local-dev", "compose.app.yaml");
export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://iroha:iroha_dev@127.0.0.1:5432/iroha?sslmode=disable";
export const DB_USER = process.env.IROHA_DB_USER ?? "iroha";
export const DB_NAME = process.env.IROHA_DB_NAME ?? "iroha";
export const DB_PASSWORD = process.env.IROHA_DB_PASSWORD ?? "iroha_dev";
// DB-backed Go tests wipe tables, so they get their own database. The name
// prefix is what apps/iroha-runtime/testdb accepts.
export const TEST_DB_NAME = "iroha_test";
export const TEST_DATABASE_URL =
  process.env.IROHA_TEST_DATABASE_URL ??
  `postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/${TEST_DB_NAME}?sslmode=disable`;

const USAGE =
  "usage: bun scripts/dev_stack.ts {start|deps|stop|status|logs|reset|wait|test-db|container-cmd|build|save}";
const DB_FILE = path.join(import.meta.dir, "db.ts");

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Deps {
  /** Run with inherited stdio, echo the command, and return the exit code. */
  run: (cmd: string[], env?: Record<string, string>) => number;
  /** Run with inherited stdio and no echo (a stream that is piped must stay clean). */
  runQuiet: (cmd: string[]) => number;
  /** Run with inherited stdio, echo the command, and throw on a non-zero exit. */
  checkRun: (cmd: string[]) => void;
  /** Run with captured output. */
  capture: (cmd: string[], cwd?: string) => RunResult;
  /** Wait before the next probe. */
  sleep: (seconds: number) => void;
  /** Current monotonic time in seconds. */
  now: () => number;
}

export class CliExit extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

function spawnInherit(cmd: string[], env?: Record<string, string>): number {
  return Bun.spawnSync(cmd, { cwd: ROOT, env: env ?? process.env, stdout: "inherit", stderr: "inherit" })
    .exitCode;
}

export const realDeps: Deps = {
  run: (cmd, env) => {
    console.log(`+ ${cmd.join(" ")}`);
    return spawnInherit(cmd, env);
  },
  runQuiet: (cmd) => spawnInherit(cmd),
  checkRun: (cmd) => {
    console.log(`+ ${cmd.join(" ")}`);
    const code = spawnInherit(cmd);
    if (code !== 0) {
      throw new CliExit(code, `command failed: ${cmd.join(" ")}`);
    }
  },
  capture: (cmd, cwd) => {
    const result = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  },
  sleep: (seconds) => Bun.sleepSync(Math.round(seconds * 1000)),
  now: () => performance.now() / 1000,
};

function isColima(cmd: string[]): boolean {
  return cmd.length > 0 && path.basename(cmd[0]) === "colima";
}

function which(name: string): string | undefined {
  return Bun.which(name, { PATH: process.env.PATH ?? "" }) ?? undefined;
}

/** The runtime prefix: `podman`, `colima nerdctl`, or an IROHA_CONTAINER override. */
export function containerCmd(): string[] {
  const configured = (process.env.IROHA_CONTAINER ?? "").trim();
  if (configured) {
    return configured.split(/\s+/);
  }
  const podmanEnv = (process.env.PODMAN ?? "").trim();
  if (podmanEnv) {
    return [podmanEnv];
  }
  const podman = which("podman");
  if (podman) {
    return [podman];
  }
  const colima = which("colima");
  if (colima) {
    return [colima, "nerdctl"];
  }
  console.error(
    "podman or colima (started with `colima start --runtime containerd`) is required. " +
      "Install one or set IROHA_CONTAINER='colima nerdctl' (or PODMAN=/path/to/podman).",
  );
  throw new CliExit(2, "no container runtime");
}

function nerdctlSubcmd(prefix: string[], subcmd: string, args: string[]): string[] {
  return isColima(prefix) ? [...prefix, "--", subcmd, ...args] : [...prefix, subcmd, ...args];
}

export function composeCmd(): string[] {
  const prefix = containerCmd();
  let composePrefix: string[];
  if ((process.env.IROHA_CONTAINER ?? "").trim() || isColima(prefix)) {
    composePrefix = nerdctlSubcmd(prefix, "compose", []);
  } else {
    const compose = (process.env.PODMAN_COMPOSE ?? "").trim() || which("podman-compose");
    if (!compose) {
      console.error(
        "podman-compose is required. Install it or set PODMAN_COMPOSE=/path/to/podman-compose.",
      );
      throw new CliExit(2, "no compose command");
    }
    composePrefix = [compose];
  }
  return [...composePrefix, "-f", COMPOSE_FILE, "-f", APP_COMPOSE_FILE, "-p", "iroha-dev"];
}

export function composeArgv(args: string[]): string[] {
  return [...composeCmd(), ...args];
}

export function composeExecCmd(service: string, args: string[]): string[] {
  const base = composeCmd();
  // nerdctl compose rejects `-T`; podman-compose needs it so exec does not take a tty.
  const ttyFlag = isColima(base) ? "-i" : "-T";
  return [...base, "exec", ttyFlag, service, ...args];
}

export function buildCmd(args: string[]): string[] {
  return nerdctlSubcmd(containerCmd(), "build", args);
}

export function saveCmd(args: string[]): string[] {
  return nerdctlSubcmd(containerCmd(), "save", args);
}

export function machineInfoCmd(): string[] {
  const prefix = containerCmd();
  return isColima(prefix) ? [prefix[0], "status"] : [...prefix, "machine", "info"];
}

/** Start the existing container machine; never create one with an unknown disk size. */
export function ensureMachine(deps: Deps = realDeps): void {
  if (deps.capture(machineInfoCmd(), ROOT).code === 0) {
    return;
  }
  const container = containerCmd();
  if (isColima(container)) {
    if (deps.capture([container[0], "start"], ROOT).code === 0) {
      return;
    }
    console.error(
      "Colima is unavailable. Start an existing VM with `colima start --runtime containerd` " +
        "(the containerd runtime is required for `colima nerdctl`).",
    );
    throw new CliExit(2, "colima unavailable");
  }
  if (deps.capture([...container, "machine", "start"], ROOT).code === 0) {
    return;
  }
  console.error(
    "Podman is unavailable. Start an existing machine with `podman machine start`; " +
      "if none exists, initialize one with a deliberate disk size (for example `--disk-size 30`).",
  );
  throw new CliExit(2, "podman unavailable");
}

export function waitForDb(timeoutS = 60, deps: Deps = realDeps): number {
  const deadline = deps.now() + timeoutS;
  const cmd = composeExecCmd("db", [
    "pg_isready",
    "-h",
    "127.0.0.1",
    "-p",
    "5432",
    "-U",
    DB_USER,
    "-d",
    DB_NAME,
  ]);
  while (deps.now() < deadline) {
    const result = deps.capture(cmd, ROOT);
    if (result.code === 0) {
      process.stdout.write(result.stdout);
      return 0;
    }
    deps.sleep(1);
  }
  console.error(`database did not become ready within ${timeoutS}s`);
  return 1;
}

function migrate(deps: Deps): number {
  return deps.run([process.execPath, DB_FILE, "apply"], {
    ...process.env,
    DATABASE_URL,
  } as Record<string, string>);
}

/** Drop and recreate the disposable integration database, then migrate it. */
export function recreateTestDb(deps: Deps = realDeps): number {
  const base = composeExecCmd("db", [
    "env",
    `PGPASSWORD=${DB_PASSWORD}`,
    "psql",
    "-h",
    "127.0.0.1",
    "-U",
    DB_USER,
    "-d",
    DB_NAME,
    "-v",
    "ON_ERROR_STOP=1",
  ]);
  for (const statement of [
    `drop database if exists ${TEST_DB_NAME} with (force)`,
    `create database ${TEST_DB_NAME} owner ${DB_USER}`,
  ]) {
    if (deps.run([...base, "-c", statement]) !== 0) {
      return 1;
    }
  }
  return deps.run([process.execPath, DB_FILE, "apply"], {
    ...process.env,
    DATABASE_URL: TEST_DATABASE_URL,
  } as Record<string, string>);
}

function startDatabase(deps: Deps): void {
  deps.checkRun(composeArgv(["up", "-d", "db"]));
  if (waitForDb(60, deps) !== 0) {
    throw new CliExit(1, "database not ready");
  }
}

function startApp(deps: Deps): number {
  return deps.run(composeArgv(["up", "--build", "-d", "server", "job", "web"]));
}

export function main(argv: string[] = process.argv.slice(2), deps: Deps = realDeps): number {
  const action = argv[0];
  if (!action) {
    console.error(USAGE);
    return 2;
  }
  if (action === "build" || action === "save") {
    if (argv.length < 2) {
      console.error(USAGE);
      return 2;
    }
    // `save` streams an image on stdout for `k3s ctr images import`: no echo.
    return action === "build"
      ? deps.run(buildCmd(argv.slice(1)))
      : deps.runQuiet(saveCmd(argv.slice(1)));
  }

  if (
    argv.length !== 1 ||
    ![
      "start",
      "deps",
      "stop",
      "status",
      "logs",
      "reset",
      "wait",
      "test-db",
      "container-cmd",
    ].includes(action)
  ) {
    console.error(USAGE);
    return 2;
  }

  if (action === "container-cmd") {
    console.log(containerCmd().join(" "));
    return 0;
  }
  if (action === "wait") {
    return waitForDb(60, deps);
  }

  ensureMachine(deps);
  if (action === "start" || action === "deps") {
    startDatabase(deps);
    if (migrate(deps) !== 0) {
      return 1;
    }
    return action === "start" ? startApp(deps) : 0;
  }
  if (action === "test-db") {
    startDatabase(deps);
    return recreateTestDb(deps);
  }
  if (action === "stop") {
    return deps.run(composeArgv(["down"]));
  }
  if (action === "status") {
    return deps.run(composeArgv(["ps"]));
  }
  if (action === "logs") {
    return deps.run(composeArgv(["logs", "db"]));
  }

  deps.checkRun(composeArgv(["down", "-v"]));
  startDatabase(deps);
  if (migrate(deps) !== 0) {
    return 1;
  }
  return startApp(deps);
}

if (import.meta.main) {
  try {
    process.exit(main());
  } catch (error) {
    if (error instanceof CliExit) {
      process.exit(error.code);
    }
    throw error;
  }
}
