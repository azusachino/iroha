#!/usr/bin/env bun
/**
 * Isolated release-candidate gate: a throwaway PostGIS container, the seeded
 * production server and web preview, the API contract, the performance gate and
 * the browser matrix at both colour modes.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { login, ownerGetter } from "./iroha_auth.ts";
import { browserMatrix } from "./release_candidate/browser.ts";
import {
  DATABASE_URL_ENV,
  IROHA_ALLOWED_ORIGINS_ENV,
  IROHA_DATABASE_URL_ENV,
  IROHA_DATA_DIR_ENV,
  IROHA_SERVER_ADDR_ENV,
  IROHA_TIMEZONE_ENV,
  PERFORMANCE_SEED_FILE,
  POSTGIS_IMAGE,
  PUBLIC_IROHA_API_BASE_ENV,
  PUBLIC_IROHA_TIMEZONE_ENV,
  RESET_FILE,
  ROOT,
  SEED_FILE,
  SERVER_DIR,
  WEB_DIR,
  freePort,
  requireCommands,
  run,
  waitUrl,
} from "./release_candidate/config.ts";
import { assertApiContract, performanceGate } from "./release_candidate/contract.ts";

interface Child {
  pid: number;
  kill: (signal?: NodeJS.Signals | number) => void;
}

function terminate(process: Child | null): void {
  if (!process) {
    return;
  }
  try {
    process.kill("SIGTERM");
  } catch {
    return;
  }
  // A `go run`/`bun run` wrapper spawns children in its own session; killing the
  // group is what actually stops the server.
  try {
    globalThis.process.kill(-process.pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

function psqlStdin(container: string, file: string, label: string): void {
  console.log(`+ ${label}`);
  run(["podman", "exec", "-i", "--env", "PGPASSWORD=iroha_dev", container,
    "psql", "-h", "127.0.0.1", "-v", "ON_ERROR_STOP=1", "-U", "iroha", "-d", "iroha"], {
    stdinFile: file,
  });
}

export async function main(): Promise<number> {
  requireCommands();
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  const container = `iroha-rc-${suffix}`;
  const session = `iroha-rc-${suffix}`;
  const [dbPort, serverPort, webPort] = [freePort(), freePort(), freePort()];
  const databaseUrl = `postgres://iroha:iroha_dev@127.0.0.1:${dbPort}/iroha?sslmode=disable`;
  const serverUrl = `http://127.0.0.1:${serverPort}`;
  const webUrl = `http://127.0.0.1:${webPort}`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "iroha-rc-data-"));
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    [DATABASE_URL_ENV]: databaseUrl,
    [IROHA_DATABASE_URL_ENV]: databaseUrl,
    [IROHA_SERVER_ADDR_ENV]: `127.0.0.1:${serverPort}`,
    [IROHA_TIMEZONE_ENV]: "Asia/Tokyo",
    [IROHA_ALLOWED_ORIGINS_ENV]: webUrl,
    [IROHA_DATA_DIR_ENV]: dataDir,
    // Same-origin through the preview proxy, so the session cookie reaches the
    // API without credentialed CORS.
    [PUBLIC_IROHA_API_BASE_ENV]: "",
    IROHA_DEV_API_TARGET: serverUrl,
    [PUBLIC_IROHA_TIMEZONE_ENV]: "Asia/Tokyo",
  };
  let serverProcess: Child | null = null;
  let webProcess: Child | null = null;

  try {
    run(["podman", "run", "--detach", "--rm", "--name", container,
      "--publish", `127.0.0.1:${dbPort}:5432`,
      "--env", "POSTGRES_DBNAME=iroha",
      "--env", "POSTGRES_USER=iroha",
      "--env", "POSTGRES_PASS=iroha_dev",
      POSTGIS_IMAGE]);

    const deadline = performance.now() + 90_000;
    let consecutiveReady = 0;
    let ready = false;
    while (performance.now() < deadline) {
      let code = 1;
      try {
        run(["podman", "exec", "--env", "PGPASSWORD=iroha_dev", container,
          "psql", "-h", "127.0.0.1", "-U", "iroha", "-d", "iroha", "-c", "select 1"], { quiet: true });
        code = 0;
      } catch {
        code = 1;
      }
      if (code === 0) {
        consecutiveReady += 1;
        if (consecutiveReady === 3) {
          ready = true;
          break;
        }
      } else {
        consecutiveReady = 0;
      }
      await Bun.sleep(1000);
    }
    if (!ready) {
      throw new Error("isolated database did not become ready");
    }

    run([process.execPath, path.join(ROOT, "scripts", "db.ts"), "apply"], { env });
    run(["mise", "exec", "--", "env", `${DATABASE_URL_ENV}=${databaseUrl}`,
      // The container is created for this run and discarded after it.
      "IROHA_TEST_DB_DISPOSABLE=1",
      "go", "-C", SERVER_DIR, "test", "-p", "1", "-tags=integration", "./..."]);
    psqlStdin(container, RESET_FILE, "reset isolated database after integration tests");
    psqlStdin(container, SEED_FILE, "seed isolated release-candidate database");
    psqlStdin(container, PERFORMANCE_SEED_FILE, "seed isolated performance database");
    run(["make", "web-build"], { env });

    console.log("+ start production server");
    serverProcess = Bun.spawn(
      ["mise", "exec", "--", "go", "-C", SERVER_DIR, "run", "./cmd/iroha-server"],
      { cwd: ROOT, env, stdout: "inherit", stderr: "inherit" },
    );
    await waitUrl(`${serverUrl}/healthz`);
    await waitUrl(`${serverUrl}/readyz`);
    const readiness = await (await fetch(`${serverUrl}/readyz`)).json() as { status?: string };
    if (readiness.status !== "ready") {
      throw new Error(`database readiness contract failed: ${JSON.stringify(readiness)}`);
    }
    // The isolated database has no owner: create a throwaway one.
    const owner = await login(serverUrl, {
      username: "rc-owner",
      password: crypto.randomUUID().replaceAll("-", ""),
      allowSetup: true,
    });
    await assertApiContract(serverUrl);
    await performanceGate(serverUrl, container);

    console.log("+ start production web preview");
    webProcess = Bun.spawn(
      ["mise", "exec", "--", "bun", "run", "preview", "--host", "127.0.0.1", "--port", String(webPort)],
      { cwd: WEB_DIR, env, stdout: "inherit", stderr: "inherit" },
    );
    await waitUrl(webUrl);
    browserMatrix(webUrl, session, owner);
    void ownerGetter;
    console.log("release-candidate gate passed");
    return 0;
  } finally {
    Bun.spawnSync(["agent-browser", "--session", session, "close"], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    terminate(webProcess);
    terminate(serverProcess);
    Bun.spawnSync(["podman", "rm", "--force", container], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    process.exit(await main());
  } catch (error) {
    console.error(`release-candidate: ${(error as Error).message}`);
    process.exit(1);
  }
}
