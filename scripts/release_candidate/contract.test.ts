import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { assertApiContract, getJson, getStatus, performanceGate, postJson, timedJson } from "./contract.ts";

const APPLIED = {
  expenses: 0,
  reportMonth: "2026-08",
  movements: 0,
  hits: new Map<string, number>(),
  mutations: 0,
};

function expense(id: string, currency: string): Record<string, unknown> {
  return { id, currency, month: "2026-08", source: { kind: "release-candidate" } };
}

function report(month: string): Record<string, unknown> {
  const empty = month !== "2026-08";
  const section = (key: string, value: number) => ({
    state: empty ? "empty" : "observed",
    data: empty ? null : { [key]: value },
  });
  return {
    period: { month, timezone: "Asia/Tokyo" },
    sections: {
      movement: section("activity_count", 1),
      sleep: section("session_count", 1),
      daily_health: section("observed_days", 1),
      media: section("completed_count", 1),
      expenses: section("expense_count", 56),
    },
  };
}

function metricSeries(value: number): Record<string, unknown> {
  return {
    series: [
      {
        points: [{ period: "2026-08-02", value, observed_days: 1 }],
        coverage: {
          expected_periods: 31,
          observed_periods: 1,
          observation_state: "partial",
          collection_completeness: "unknown",
        },
        source: { source_kinds: ["release-candidate"] },
      },
    ],
  };
}

function movementSeries(): Record<string, unknown> {
  return { series: [{ points: [{ period: "2026-08", value: 8000 }] }] };
}

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    const key = `${request.method} ${url.pathname}${url.search}`;
    if (request.method === "POST" && url.pathname === "/api/v1/expenses") {
      await request.text();
      APPLIED.mutations += 1;
      APPLIED.hits.clear();
      return Response.json({ id: "mutated" }, { status: 201 });
    }
    if (url.pathname === "/api/v1/expenses") {
      const limit = Number(url.searchParams.get("limit") ?? "0");
      if (limit === 100) {
        const items = Array.from({ length: 56 }, (_, index) =>
          expense(`e${index}`, index < 50 ? "JPY" : "USD"),
        );
        return Response.json({ items, has_more: false });
      }
      if (url.searchParams.get("cursor") === "c2") {
        return Response.json({ items: Array.from({ length: 6 }, (_, index) => expense(`e${50 + index}`, "USD")), has_more: false });
      }
      const items = Array.from({ length: 50 }, (_, index) => expense(`e${index}`, "JPY"));
      return Response.json({ items, has_more: true, next_cursor: "c2" });
    }
    if (url.pathname === "/api/v1/reports/monthly") {
      return Response.json(report(url.searchParams.get("month") ?? ""));
    }
    if (url.pathname === "/api/v1/reports/monthly-series") {
      const seen = APPLIED.hits.get(key) ?? 0;
      APPLIED.hits.set(key, seen + 1);
      return Response.json({ series: [{}] }, { headers: { "x-iroha-cache": seen === 0 ? "MISS" : "HIT" } });
    }
    if (url.pathname.startsWith("/api/v1/metrics/")) {
      if (url.searchParams.get("dimension") === "currency:JPY") {
        return Response.json({ code: "invalid_dimension", message: "unknown dimension" }, { status: 400 });
      }
      const from = url.searchParams.get("from") ?? "";
      if (from !== "2025-12-01" && from !== "2016-01-01") {
        // The seeded contract window: fixed points, no cache headers.
        return Response.json(
          url.pathname.includes("movement.distance_m") ? movementSeries() : metricSeries(12345),
        );
      }
      // The performance windows: MISS then HIT, until a mutation clears the cache.
      const seen = APPLIED.hits.get(key) ?? 0;
      APPLIED.hits.set(key, seen + 1);
      return Response.json(metricSeries(url.pathname.includes("movement.distance_m") ? 8000 : 12345), {
        headers: { "x-iroha-cache": seen === 0 ? "MISS" : "HIT" },
      });
    }
    return Response.json({ code: "not_found" }, { status: 404 });
  },
});
const base = `http://127.0.0.1:${server.port}`;

const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), "rc-bin-"));
const originalPath = process.env.PATH;

beforeAll(() => {
  // psqlScalar reaches Postgres through `podman exec`; the gate only reads the values.
  fs.writeFileSync(path.join(fakeBin, "podman"), "#!/bin/sh\nexpr \"$*\"; echo 42\nexit 0\n");
  fs.chmodSync(path.join(fakeBin, "podman"), 0o755);
  process.env.PATH = `${fakeBin}:${originalPath ?? ""}`;
});

afterAll(() => {
  process.env.PATH = originalPath;
  fs.rmSync(fakeBin, { recursive: true, force: true });
  server.stop(true);
});

describe("release_candidate contract", () => {
  test("getJson, postJson and getStatus read the response body", async () => {
    expect((await getJson(`${base}/api/v1/reports/monthly?month=2026-08`)).period).toBeDefined();
    expect((await postJson(`${base}/api/v1/expenses`, { amount_minor: 1 })).id).toBe("mutated");
    expect((await getStatus(`${base}/api/v1/nothing`))[0]).toBe(404);
    const timed = await timedJson(`${base}/api/v1/reports/monthly-series?end=2025-12&months=12`);
    expect(timed.headers["x-iroha-cache"]).toBeDefined();
  });

  test("assertApiContract accepts the seeded fixture", async () => {
    await expect(assertApiContract(base)).resolves.toBeUndefined();
  });

  test("assertApiContract rejects an empty report period that is not empty", async () => {
    const failing = Bun.serve({
      port: 0,
      fetch: () => Response.json({ items: [], has_more: false }),
    });
    await expect(assertApiContract(`http://127.0.0.1:${failing.port}`)).rejects.toThrow(
      /expense pagination boundary failed/,
    );
    failing.stop(true);
  });

  test("performanceGate records MISS then HIT and a mutation invalidation", async () => {
    APPLIED.hits.clear();
    APPLIED.mutations = 0;
    await expect(performanceGate(base, "container")).resolves.toBeUndefined();
  });
});
