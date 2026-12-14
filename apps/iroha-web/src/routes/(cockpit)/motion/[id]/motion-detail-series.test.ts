import { describe, expect, test } from "vitest";
import type { SamplingPoint } from "$lib/api";
import {
  calculateLapsFromRoute,
  distanceToMeters,
  hasRouteLineFor,
  sampleRouteFromSamplings,
} from "./motion-detail-series";

function sampling(
  type: string,
  ts: string,
  value: number,
  unit = "count",
): SamplingPoint {
  return { id: `${type}-${ts}`, sampling_type: type, ts, value, unit };
}

describe("distanceToMeters", () => {
  test("converts km and mi and passes other units through as meters", () => {
    expect(distanceToMeters(1, "km")).toBe(1000);
    expect(distanceToMeters(1, "mi")).toBeCloseTo(1609.344);
    expect(distanceToMeters(250, "m")).toBe(250);
  });
});

describe("sampleRouteFromSamplings", () => {
  test("builds a cumulative sample-derived series from distance samples", () => {
    const points = sampleRouteFromSamplings([
      sampling("heart_rate", "2026-12-11T06:00:30Z", 150, "count/min"),
      sampling("distance", "2026-12-11T06:00:00Z", 0.5, "km"),
      sampling("distance", "2026-12-11T06:00:30Z", 0.25, "km"),
    ]);
    expect(points).toHaveLength(2);
    expect(points[0].distance_m).toBe(500);
    expect(points[1].distance_m).toBe(750);
    // Sample-derived points have no geography behind them.
    expect(Number.isFinite(points[0].lat)).toBe(false);
    expect(hasRouteLineFor(points)).toBe(false);
    // Consecutive deltas populate pace, and HR associates by nearest ts.
    expect(points[1].speed_mps).toBeCloseTo(250 / 30);
    expect(points[1].heart_rate).toBe(150);
  });

  test("falls back to running_speed samples when no distance stream exists", () => {
    const points = sampleRouteFromSamplings([
      sampling("running_speed", "2026-12-11T06:00:00Z", 3.0, "m/s"),
      sampling("running_speed", "2026-12-11T06:00:10Z", 2.5, "m/s"),
    ]);
    expect(points).toHaveLength(2);
    expect(points[0].speed_mps).toBe(3.0);
    expect(points.every((point) => point.distance_m == null)).toBe(true);
  });

  test("returns an empty series when neither distance nor speed samples exist", () => {
    expect(sampleRouteFromSamplings([])).toEqual([]);
    expect(
      sampleRouteFromSamplings([
        sampling("heart_rate", "2026-12-11T06:00:00Z", 140),
      ]),
    ).toEqual([]);
  });

  test("derives kilometer splits with a retained partial tail lap, as Apple does", () => {
    const points = sampleRouteFromSamplings([
      sampling("distance", "2026-12-11T06:01:00Z", 0.7, "km"),
      sampling("distance", "2026-12-11T06:02:00Z", 0.7, "km"),
      sampling("distance", "2026-12-11T06:03:00Z", 0.7, "km"),
      sampling("distance", "2026-12-11T06:04:00Z", 0.6, "km"),
      sampling("heart_rate", "2026-12-11T06:01:05Z", 160, "count/min"),
    ]);
    const laps = calculateLapsFromRoute(points, "run");
    expect(laps).toHaveLength(2);
    expect(laps[0]).toMatchObject({ lap_no: 1, distance_m: 1400 });
    expect(laps[0].avg_hr).toBe(160);
    expect(laps[1].distance_m).toBe(600);
    expect(laps[1].avg_pace_s_per_km).toBeCloseTo(60 / 0.6);
  });
});
