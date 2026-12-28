/** Shared configuration and process helpers for the release-candidate gate. */

import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "..", "..");
export const SERVER_DIR = path.join(ROOT, "apps", "iroha-server");
export const WEB_DIR = path.join(ROOT, "apps", "iroha-web");
export const SEED_FILE = path.join(ROOT, "scripts", "release_candidate_seed.sql");
export const PERFORMANCE_SEED_FILE = path.join(ROOT, "scripts", "release_candidate_performance_seed.sql");
export const RESET_FILE = path.join(ROOT, "scripts", "release_candidate_reset.sql");
export const POSTGIS_IMAGE = "docker.io/kartoza/postgis:18.4-3.6.4--v2026.06.21";
export const DATABASE_URL_ENV = "DATABASE_URL";
export const IROHA_DATABASE_URL_ENV = "IROHA_DATABASE_URL";
export const IROHA_SERVER_ADDR_ENV = "IROHA_SERVER_ADDR";
export const IROHA_TIMEZONE_ENV = "IROHA_TIMEZONE";
export const IROHA_ALLOWED_ORIGINS_ENV = "IROHA_ALLOWED_ORIGINS";
export const IROHA_DATA_DIR_ENV = "IROHA_DATA_DIR";
export const PUBLIC_IROHA_API_BASE_ENV = "PUBLIC_IROHA_API_BASE";
export const PUBLIC_IROHA_TIMEZONE_ENV = "PUBLIC_IROHA_TIMEZONE";
export const THEMES = ["grapher"];
export const MODES = ["light", "dark"];
export const REPORT_EXPECTED_TEXT = "1 completed";
export const METRIC_EXPECTED_TEXT = "Steps";
export const ROUTES: Array<[string, number, string, number]> = [
  ["expenses?month=2026-08", 1, "Fixture merchant 55", 2],
  ["reports?month=2026-08", 4, REPORT_EXPECTED_TEXT, 4],
  ["metrics?metric=health.steps&date=2026-08", 1, METRIC_EXPECTED_TEXT, 1],
];
// The first route pays for a cold `vite preview` compile, and expenses paginates
// its 56-row fixture across two API calls, so poll for fixture data instead of
// guessing a flat settle wait.
export const ROUTE_SETTLE_POLL_MS = 400;
export const ROUTE_SETTLE_TIMEOUT_S = 20;

export function freePort(): number {
  const server = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = server.port ?? 0;
  server.stop(true);
  return port;
}

export function requireCommands(): void {
  const missing = ["podman", "agent-browser", "mise"].filter(
    (name) => !Bun.which(name, { PATH: process.env.PATH ?? "" }),
  );
  if (missing.length > 0) {
    throw new Error(`missing required commands: ${missing.join(", ")}`);
  }
}

export interface RunOptions {
  env?: Record<string, string | undefined>;
  /** File whose bytes become the command's stdin. */
  stdinFile?: string;
  /** Quiet `/dev/null`-style execution, for readiness probes. */
  quiet?: boolean;
}

export function run(command: string[], options: RunOptions = {}): void {
  if (!options.quiet) {
    console.log(`+ ${command.join(" ")}`);
  }
  const stdin = options.stdinFile ? Bun.file(options.stdinFile) : undefined;
  const result = Bun.spawnSync(command, {
    cwd: ROOT,
    env: (options.env ?? process.env) as Record<string, string>,
    stdin: stdin ?? "ignore",
    stdout: options.quiet ? "pipe" : "inherit",
    stderr: options.quiet ? "pipe" : "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`${command.join(" ")} exited ${result.exitCode}`);
  }
}

export async function waitUrl(url: string, timeoutS = 90): Promise<void> {
  const deadline = performance.now() + timeoutS * 1000;
  while (performance.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.status < 500) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await Bun.sleep(500);
  }
  throw new Error(`timed out waiting for ${url}`);
}

export function psqlScalar(container: string, statement: string): string | null {
  const result = Bun.spawnSync(
    [
      "podman", "exec", "--env", "PGPASSWORD=iroha_dev", container,
      "psql", "-h", "127.0.0.1", "-At", "-U", "iroha", "-d", "iroha", "-c", statement,
    ],
    { cwd: ROOT, env: process.env, stdout: "pipe", stderr: "pipe" },
  );
  return result.exitCode === 0 ? result.stdout.toString().trim() : null;
}

export function percentile(values: number[], fraction: number): number {
  const ordered = [...values].sort((left, right) => left - right);
  if (ordered.length === 0) {
    return 0.0;
  }
  return ordered[Math.min(ordered.length - 1, Math.trunc((ordered.length - 1) * fraction))];
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
