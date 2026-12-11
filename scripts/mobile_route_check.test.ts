import { describe, expect, test } from "bun:test";

import {
  accessibilityFailures,
  expectedRouteUrl,
  parseViewports,
  reportRoute,
  routeInventory,
} from "./mobile_route_check.ts";

function state(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    skipLink: { exists: true, targetExists: true },
    mainCount: 1,
    footerInMain: false,
    headingSummary: { h1Count: 1, firstHeading: "H1" },
    focusOrderMismatch: false,
    smallTargetCount: 0,
    focusContrast: 3.1,
    mouseOnlyRows: 0,
    periodDrillLabelFailures: 0,
    ...overrides,
  };
}

describe("mobile_route_check inventory", () => {
  test("covers canonical, alias and detail routes without duplicates", () => {
    const routes = routeInventory("activity-1", "sleep-1", "media-1").map(([route]) => route);
    expect(routes).toContain("/");
    expect(routes).toContain("/motion/activity-1");
    expect(routes).toContain("/activities/activity-1");
    expect(routes).toContain("/sleep/sleep-1");
    expect(routes).toContain("/media/media-1");
    expect(routes).toContain("/expenses?month=2026-08");
    expect(new Set(routes).size).toBe(routes.length);
  });

  test("expected url keeps canonical period contracts", () => {
    const year = new Date().getFullYear();
    expect(expectedRouteUrl("/night", "/night")).toBe(`/night?date=${year}`);
    expect(expectedRouteUrl("/sleep", "/night")).toBe(`/night?date=${year}`);
    expect(expectedRouteUrl("/motion", "/motion")).toBe(`/motion?date=${year}`);
    expect(expectedRouteUrl("/expenses?month=2026-08", "/expenses")).toBe("/expenses?month=2026-08");
  });

  test("parse viewports accepts the compact matrix and rejects junk", () => {
    expect(parseViewports({ VIEWPORTS: "320x844, 414x896" })).toEqual([
      [320, 844],
      [414, 896],
    ]);
    expect(() => parseViewports({ VIEWPORTS: "320" })).toThrow(/WIDTHxHEIGHT/);
    expect(() => parseViewports({ VIEWPORTS: "0x844" })).toThrow(/positive/);
  });

  test("report route redacts detail identifiers", () => {
    expect(reportRoute("/motion/private-activity-id")).toBe("/motion/:id");
    expect(reportRoute("/expenses?month=2026-08")).toBe("/expenses?month=2026-08");
  });
});

describe("mobile_route_check accessibility contract", () => {
  test("reports verified compact defects", () => {
    expect(
      accessibilityFailures(
        state({
          skipLink: { exists: false, targetExists: false },
          headingSummary: { h1Count: 1, firstHeading: "H2" },
          focusOrderMismatch: true,
          smallTargetCount: 1,
          focusContrast: 2.5,
          periodDrillLabelFailures: 1,
        }),
        [375, 844],
      ),
    ).toEqual([
      "missing or invalid skip link",
      "H1 is not the single first exposed heading",
      "compact focus order differs from visual order",
      "1 standalone controls are smaller than 24x24px",
      "focus indicator contrast is below 3:1: 2.50:1",
      "period controls missing period/evidence labels: 1",
    ]);
  });

  test("accepts a conforming desktop state", () => {
    expect(accessibilityFailures(state({ focusOrderMismatch: true }), [1440, 900])).toEqual([]);
  });

  test("rejects nested main and footer in main", () => {
    expect(
      accessibilityFailures(state({ mainCount: 2, footerInMain: true, mouseOnlyRows: 1 }), [375, 844]),
    ).toEqual([
      "expected exactly one main landmark",
      "theme footer is inside the main landmark",
      "mouse-only clickable table rows: 1",
    ]);
  });
});
