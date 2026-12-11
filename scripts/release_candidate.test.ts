import { describe, expect, test } from "bun:test";

import { ROUTES, freePort, percentile, round2 } from "./release_candidate/config.ts";

describe("release_candidate.percentile", () => {
  test("returns the nearest-rank value for the request", () => {
    expect(percentile([10, 20, 30, 40], 0.5)).toBe(20);
    expect(percentile([10, 20, 30, 40], 0.95)).toBe(30);
    expect(percentile([7], 0.95)).toBe(7);
  });

  test("returns zero for an empty sample", () => {
    expect(percentile([], 0.5)).toBe(0);
  });

  test("round2 keeps two decimals", () => {
    expect(round2(1.23456)).toBe(1.23);
  });
});

describe("release_candidate.freePort", () => {
  test("hands back a usable localhost port", () => {
    const port = freePort();
    expect(port).toBeGreaterThan(0);
    expect(port).toBeLessThan(65536);
  });
});

describe("release_candidate matrix", () => {
  test("every route declares its chart, fixture text and panel minimums", () => {
    expect(ROUTES.map(([route]) => route)).toEqual([
      "expenses?month=2026-08",
      "reports?month=2026-08",
      "metrics?metric=health.steps&date=2026-08",
    ]);
    for (const [, charts, text, panels] of ROUTES) {
      expect(charts).toBeGreaterThan(0);
      expect(text.length).toBeGreaterThan(0);
      expect(panels).toBeGreaterThan(0);
    }
  });
});
