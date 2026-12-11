import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  APP_COMPOSE_FILE,
  COMPOSE_FILE,
  DB_NAME,
  ROOT,
  TEST_DB_NAME,
  TEST_DATABASE_URL,
  type Deps,
  type RunResult,
  buildCmd,
  composeArgv,
  composeCmd,
  composeExecCmd,
  containerCmd,
  ensureMachine,
  machineInfoCmd,
  main,
  recreateTestDb,
  saveCmd,
  waitForDb,
} from "./dev_stack.ts";

const CONTAINER_ENV = ["IROHA_CONTAINER", "PODMAN", "PODMAN_COMPOSE"];
const savedEnv = new Map<string, string | undefined>(
  CONTAINER_ENV.map((key) => [key, process.env[key]] as const).concat([["PATH", process.env.PATH]]),
);
const savedPath = process.env.PATH;
const fakeBinDirectories: string[] = [];

afterEach(() => {
  for (const key of CONTAINER_ENV) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  process.env.PATH = savedPath;
  while (fakeBinDirectories.length > 0) {
    fs.rmSync(fakeBinDirectories.pop() as string, { recursive: true, force: true });
  }
});

/** A PATH containing only these fake executables, so no ambient runtime is found. */
function fakeBin(...names: string[]): Record<string, string> {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dev-stack-bin-"));
  fakeBinDirectories.push(directory);
  const created: Record<string, string> = {};
  for (const name of names) {
    const executable = path.join(directory, name);
    fs.writeFileSync(executable, "#!/bin/sh\nexit 0\n");
    fs.chmodSync(executable, 0o755);
    created[name] = executable;
  }
  process.env.PATH = directory;
  for (const key of CONTAINER_ENV) {
    delete process.env[key];
  }
  return created;
}

interface DepsRecorder {
  deps: Deps;
  runs: string[][];
  quiets: string[][];
  captures: string[][];
  envs: Array<Record<string, string> | undefined>;
}

function recorder(captureCodes: number[] = []): DepsRecorder {
  const runs: string[][] = [];
  const quiets: string[][] = [];
  const captures: string[][] = [];
  const envs: Array<Record<string, string> | undefined> = [];
  let captured = 0;
  const deps: Deps = {
    run: (cmd, env) => {
      runs.push(cmd);
      envs.push(env);
      return 0;
    },
    runQuiet: (cmd) => {
      quiets.push(cmd);
      return 0;
    },
    checkRun: (cmd) => {
      runs.push(cmd);
    },
    capture: (cmd): RunResult => {
      captures.push(cmd);
      const code = captureCodes[captured] ?? 0;
      captured += 1;
      return { code, stdout: "", stderr: "" };
    },
    sleep: () => {},
    now: () => 0,
  };
  return { deps, runs, quiets, captures, envs };
}

const composeFiles = ["-f", COMPOSE_FILE, "-f", APP_COMPOSE_FILE, "-p", "iroha-dev"];

describe("dev_stack.containerCmd", () => {
  test("prefers the configured PODMAN path", () => {
    process.env.PODMAN = "/tmp/custom-podman";
    expect(containerCmd()).toEqual(["/tmp/custom-podman"]);
  });

  test("IROHA_CONTAINER takes precedence over PATH and PODMAN", () => {
    fakeBin("podman", "podman-compose");
    process.env.PODMAN = "/tmp/custom-podman";
    process.env.IROHA_CONTAINER = "colima nerdctl";
    expect(containerCmd()).toEqual(["colima", "nerdctl"]);
    expect(composeCmd()).toEqual(["colima", "nerdctl", "--", "compose", ...composeFiles]);
  });

  test("resolves podman from PATH with podman-compose", () => {
    const bins = fakeBin("podman", "podman-compose");
    expect(containerCmd()).toEqual([bins.podman]);
    expect(composeCmd()).toEqual([bins["podman-compose"], ...composeFiles]);
  });

  test("resolves colima nerdctl when podman is absent", () => {
    const bins = fakeBin("colima");
    expect(containerCmd()).toEqual([bins.colima, "nerdctl"]);
    expect(composeCmd()).toEqual([bins.colima, "nerdctl", "--", "compose", ...composeFiles]);
  });

  test("prefers podman when both are on PATH", () => {
    const bins = fakeBin("podman", "colima");
    expect(containerCmd()).toEqual([bins.podman]);
  });

  test("exits with a single-line message when no runtime exists", () => {
    fakeBin();
    expect(() => containerCmd()).toThrow();
  });

  test("compose uses both compose files", () => {
    process.env.PODMAN = "podman";
    process.env.PODMAN_COMPOSE = "podman-compose";
    expect(composeCmd()).toEqual(["podman-compose", ...composeFiles]);
  });
});

describe("dev_stack.ensureMachine", () => {
  test("starts the existing podman machine", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, captures } = recorder([1, 0]);
    ensureMachine(deps);
    expect(captures.at(-1)).toEqual(["podman", "machine", "start"]);
  });

  test("starts colima when the runtime resolved to colima", () => {
    process.env.IROHA_CONTAINER = "/opt/homebrew/bin/colima nerdctl";
    const { deps, captures } = recorder([1, 0]);
    ensureMachine(deps);
    expect(captures.at(-1)).toEqual(["/opt/homebrew/bin/colima", "start"]);
  });

  test("does nothing when the machine already answers", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, captures } = recorder([0]);
    ensureMachine(deps);
    expect(captures).toEqual([["podman", "machine", "info"]]);
  });
});

describe("dev_stack.main", () => {
  test("container-cmd prints the resolved prefix", () => {
    process.env.IROHA_CONTAINER = "/opt/homebrew/bin/colima nerdctl";
    expect(main(["container-cmd"], recorder().deps)).toBe(0);
  });

  test("wait delegates to waitForDb", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, captures } = recorder([0]);
    expect(main(["wait"], deps)).toBe(0);
    expect(captures[0].slice(0, 2)).toEqual(["podman", "compose"]);
    expect(captures[0].slice(8, 12)).toEqual(["exec", "-T", "db", "pg_isready"]);
  });

  test("usage rejects an unknown action", () => {
    expect(main(["nope"], recorder().deps)).toBe(2);
    expect(main(["start", "extra"], recorder().deps)).toBe(2);
  });

  test("build and save go through the runtime prefix", () => {
    process.env.IROHA_CONTAINER = "colima nerdctl";
    const recorderState = recorder();
    expect(main(["build", "-t", "iroha:test", "."], recorderState.deps)).toBe(0);
    expect(recorderState.runs.at(-1)).toEqual([
      "colima",
      "nerdctl",
      "--",
      "build",
      "-t",
      "iroha:test",
      ".",
    ]);
    expect(main(["save", "iroha:test"], recorderState.deps)).toBe(0);
    // save streams an image on stdout, so it must not echo the command there.
    expect(recorderState.quiets.at(-1)).toEqual(["colima", "nerdctl", "--", "save", "iroha:test"]);
  });

  test("start brings up db, waits, migrates, then starts the apps", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, runs } = recorder([0, 0]);
    expect(main(["start"], deps)).toBe(0);
    expect(runs[0]).toEqual(["podman", "compose", ...composeFiles, "up", "-d", "db"]);
    expect(runs[1].slice(1)).toEqual([path.join(ROOT, "scripts", "db.ts"), "apply"]);
    expect(runs[1][1].endsWith("db.ts")).toBe(true);
    expect(runs.at(-1)).toEqual([
      "podman",
      "compose",
      ...composeFiles,
      "up",
      "--build",
      "-d",
      "server",
      "job",
      "web",
    ]);
  });

  test("migrate passes DATABASE_URL to the db script", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, envs } = recorder([0, 0]);
    expect(main(["deps"], deps)).toBe(0);
    expect(envs[0]?.DATABASE_URL).toBeDefined();
    // The db script resolves sqlx from PATH, so the parent environment must survive.
    expect(envs[0]?.PATH).toBe(process.env.PATH as string);
  });
});

describe("dev_stack.recreateTestDb", () => {
  test("drops, creates, then migrates the test database", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, runs, envs } = recorder();
    expect(recreateTestDb(deps)).toBe(0);

    const statements = runs.slice(0, 2).map((cmd) => cmd[cmd.indexOf("-c") + 1]);
    expect(statements).toEqual([
      `drop database if exists ${TEST_DB_NAME} with (force)`,
      `create database ${TEST_DB_NAME} owner iroha`,
    ]);
    // Neither statement may target the dev database itself.
    for (const cmd of runs.slice(0, 2)) {
      expect(`${cmd.join(" ")} `).not.toContain(`drop database if exists ${DB_NAME} `);
    }
    expect(runs[2].slice(1)).toEqual([path.join(ROOT, "scripts", "db.ts"), "apply"]);
    expect(envs[2]?.DATABASE_URL).toBe(TEST_DATABASE_URL);
    expect(envs[2]?.PATH).toBe(process.env.PATH as string);
    expect(TEST_DATABASE_URL).toContain(`/${TEST_DB_NAME}?`);
  });

  test("stops when a statement fails", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps } = recorder();
    deps.run = () => 1;
    expect(recreateTestDb(deps)).toBe(1);
  });
});

describe("dev_stack command builders", () => {
  test("compose files stay repo-local", () => {
    expect(COMPOSE_FILE).toBe(path.join(ROOT, "ops", "local-dev", "compose.yaml"));
    expect(APP_COMPOSE_FILE).toBe(path.join(ROOT, "ops", "local-dev", "compose.app.yaml"));
  });

  test("compose exec selects the tty flag per runtime", () => {
    const bins = fakeBin("podman", "podman-compose");
    expect(composeExecCmd("db", ["pg_isready"])).toEqual([
      bins["podman-compose"],
      ...composeFiles,
      "exec",
      "-T",
      "db",
      "pg_isready",
    ]);
  });

  test("compose exec for colima passes -i and the -- separator", () => {
    const bins = fakeBin("colima");
    expect(composeExecCmd("db", ["pg_isready"])).toEqual([
      bins.colima,
      "nerdctl",
      "--",
      "compose",
      ...composeFiles,
      "exec",
      "-i",
      "db",
      "pg_isready",
    ]);
  });

  test("compose argv appends arguments for both runtimes", () => {
    const podman = fakeBin("podman", "podman-compose");
    expect(composeArgv(["up", "-d", "db"])).toEqual([
      podman["podman-compose"],
      ...composeFiles,
      "up",
      "-d",
      "db",
    ]);
    const colima = fakeBin("colima");
    expect(composeArgv(["up", "-d", "db"])).toEqual([
      colima.colima,
      "nerdctl",
      "--",
      "compose",
      ...composeFiles,
      "up",
      "-d",
      "db",
    ]);
  });

  test("build and save differ by the nerdctl separator", () => {
    const podman = fakeBin("podman");
    expect(buildCmd(["-t", "iroha:test", "."])).toEqual([podman.podman, "build", "-t", "iroha:test", "."]);
    expect(saveCmd(["iroha:test"])).toEqual([podman.podman, "save", "iroha:test"]);
    const colima = fakeBin("colima");
    expect(buildCmd(["-t", "iroha:test", "."])).toEqual([
      colima.colima,
      "nerdctl",
      "--",
      "build",
      "-t",
      "iroha:test",
      ".",
    ]);
    expect(saveCmd(["iroha:test"])).toEqual([colima.colima, "nerdctl", "--", "save", "iroha:test"]);
  });

  test("machine info differs per runtime", () => {
    const podman = fakeBin("podman");
    expect(machineInfoCmd()).toEqual([podman.podman, "machine", "info"]);
    const colima = fakeBin("colima");
    expect(machineInfoCmd()).toEqual([colima.colima, "status"]);
  });

  test("waitForDb retries until the probe is ready", () => {
    process.env.IROHA_CONTAINER = "podman";
    const { deps, captures } = recorder([1, 0]);
    expect(waitForDb(5, deps)).toBe(0);
    expect(captures).toHaveLength(2);
  });

  test("waitForDb fails after the timeout", () => {
    process.env.IROHA_CONTAINER = "podman";
    let clock = 0;
    const { deps, captures } = recorder([1, 1, 1]);
    deps.now = () => clock;
    deps.sleep = () => {
      clock += 30;
    };
    expect(waitForDb(60, deps)).toBe(1);
    expect(captures.length).toBeGreaterThan(0);
  });
});
