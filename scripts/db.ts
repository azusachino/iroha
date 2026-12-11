#!/usr/bin/env bun
/** Apply, revert or inspect SQLx migrations for one database URL. */

import { spawnSync } from "node:child_process";

export const MIGRATIONS_DIR = "apps/iroha-server/db/migrations";

export type Action = "apply" | "apply-test" | "rollback" | "status";

const SQLX_ACTION: Record<Action, string> = {
  apply: "run",
  "apply-test": "run",
  rollback: "revert",
  status: "info",
};

const USAGE = "usage: bun scripts/db.ts {apply|apply-test|rollback|status}";

function databasePath(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

export function main(
  argv: string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  call: (cmd: string[]) => number = (cmd) => spawnSync(cmd[0], cmd.slice(1), { stdio: "inherit" }).status ?? 1,
): number {
  const [action, ...rest] = argv;
  if (rest.length > 0 || !action || !(action in SQLX_ACTION)) {
    console.error(USAGE);
    return 2;
  }

  const databaseUrl = env.DATABASE_URL || env.IROHA_DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL or IROHA_DATABASE_URL is required");
    return 2;
  }

  // DB-backed Go tests truncate tables, so apply-test only ever names a throwaway database.
  if (action === "apply-test" && !databasePath(databaseUrl).startsWith("iroha_test")) {
    console.error("apply-test requires an iroha_test* database");
    return 2;
  }

  return call([
    "sqlx",
    "migrate",
    SQLX_ACTION[action as Action],
    "--source",
    MIGRATIONS_DIR,
    "--no-dotenv",
    "--database-url",
    databaseUrl,
  ]);
}

if (import.meta.main) {
  process.exit(main());
}
