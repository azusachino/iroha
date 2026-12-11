import { describe, expect, test } from "bun:test";

import { MIGRATIONS_DIR, main } from "./db.ts";

interface Call {
  cmd: string[];
}

function record(code = 0): { calls: string[][]; call: (cmd: string[]) => number } {
  const calls: string[][] = [];
  return {
    calls,
    call: (cmd: string[]) => {
      calls.push(cmd);
      return code;
    },
  };
}

describe("db.ts", () => {
  test("usage requires a known action", () => {
    const { calls, call } = record();
    expect(main([], {}, call)).toBe(2);
    expect(main(["bad"], {}, call)).toBe(2);
    expect(calls).toEqual([]);
  });

  test("requires a database url", () => {
    const { call } = record();
    expect(main(["apply"], {}, call)).toBe(2);
  });

  test("apply runs sqlx migrate run against the given url", () => {
    const { calls, call } = record();
    expect(main(["apply"], { DATABASE_URL: "postgres://example" }, call)).toBe(0);
    expect(calls).toEqual([
      [
        "sqlx",
        "migrate",
        "run",
        "--source",
        MIGRATIONS_DIR,
        "--no-dotenv",
        "--database-url",
        "postgres://example",
      ],
    ]);
  });

  test("apply-test refuses a database that is not an iroha_test database", () => {
    for (const database of ["iroha", "", "prod?label=iroha_test"]) {
      const { calls, call } = record();
      const url = `postgres://localhost/${database}`;
      expect(main(["apply-test"], { DATABASE_URL: url }, call)).toBe(2);
      expect(calls).toEqual([]);
    }
  });

  test("apply-test migrates the disposable database", () => {
    const { calls, call } = record();
    expect(main(["apply-test"], { DATABASE_URL: "postgres://localhost/iroha_test" }, call)).toBe(0);
    expect(calls[0][2]).toBe("run");
  });

  test("rollback accepts IROHA_DATABASE_URL and reverts", () => {
    const { calls, call } = record();
    expect(main(["rollback"], { IROHA_DATABASE_URL: "postgres://iroha" }, call)).toBe(0);
    expect(calls[0][2]).toBe("revert");
    expect(calls[0].at(-1)).toBe("postgres://iroha");
  });
});
