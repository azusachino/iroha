import { describe, expect, test } from "vitest";
import type { SamplingPoint } from "$lib/api";
import {
  elapsedXAxisFor,
  paceCaptionFor,
  rollingMeanByTime,
  runSampleChartsFor,
  RUN_SAMPLE_SERIES,
  samplingElapsedChartFor,
  samplingUnitFor,
  smoothedPaceFor,
} from "./indoor-series";
import { sampleRouteFromSamplings } from "./motion-detail-series";

function sampling(
  type: string,
  ts: string,
  value: number,
  unit = "count",
): SamplingPoint {
  return { id: `${type}-${ts}`, sampling_type: type, ts, value, unit };
}

describe("elapsedXAxisFor", () => {
  test("reads elapsed minutes even though indoor points carry distance", () => {
    const points = sampleRouteFromSamplings(
      [
        sampling("distance", "2026-12-11T06:01:00Z", 0.7, "km"),
        sampling("distance", "2026-12-11T06:03:00Z", 0.7, "km"),
      ],
      "2026-12-11T06:00:00Z",
    );
    const axis = elapsedXAxisFor(points);
    expect(axis.label).toBe("Time (min)");
    expect(axis.values.map((v) => Math.round(v * 100) / 100)).toEqual([
      0, 1, 3,
    ]);
  });

  test("answers an empty axis for an empty series", () => {
    expect(elapsedXAxisFor([])).toEqual({ values: [], label: "Time (min)" });
  });
});

describe("rollingMeanByTime", () => {
  test("averages neighbors inside the window and keeps sparse samples", () => {
    // Samples every second inside a 30 s window: each point averages its
    // neighbors within ±15 s.
    const times = [0, 10_000, 20_000, 30_000];
    const values = [10, 20, 30, 40];
    const smoothed = rollingMeanByTime(times, values, 30_000);
    expect(smoothed[0]).toBeCloseTo(15); // 10, 20
    expect(smoothed[1]).toBeCloseTo(20); // 10, 20, 30
    expect(smoothed[2]).toBeCloseTo(30); // 20, 30, 40
    expect(smoothed[3]).toBeCloseTo(35); // 30, 40
  });

  test("a lone sample keeps its own value and nulls never contribute", () => {
    expect(rollingMeanByTime([0], [7], 30_000)).toEqual([7]);
    expect(rollingMeanByTime([0, 1000], [null, 9], 30_000)).toEqual([null, 9]);
    expect(rollingMeanByTime([0], [null], 30_000)).toEqual([null]);
  });
});

describe("smoothedPaceFor", () => {
  test("derives s/km from distance deltas like the fixture run", () => {
    const points = sampleRouteFromSamplings(
      [
        sampling("distance", "2026-12-11T06:01:00Z", 0.7, "km"),
        sampling("distance", "2026-12-11T06:02:00Z", 0.7, "km"),
        sampling("distance", "2026-12-11T06:03:00Z", 0.7, "km"),
      ],
      "2026-12-11T06:00:00Z",
    );
    const pace = smoothedPaceFor(points, "run");
    // 0.7 km per minute is 11.667 m/s → 85.714 s/km on every interval; the
    // origin point has no speed and stays null.
    expect(pace[0]).toBeNull();
    for (const value of pace.slice(1)) {
      expect(value).toBeCloseTo(1000 / (700 / 60), 3);
    }
  });

  test("a slower interval stays raw when neighbors sit outside the window", () => {
    // Minute samples are sparser than the window: a 60 s gap puts both
    // neighbors outside ±15 s, so each interval keeps its own pace.
    const points = sampleRouteFromSamplings(
      [
        sampling("distance", "2026-12-11T06:01:00Z", 0.7, "km"),
        sampling("distance", "2026-12-11T06:02:00Z", 0.35, "km"),
        sampling("distance", "2026-12-11T06:03:00Z", 0.7, "km"),
      ],
      "2026-12-11T06:00:00Z",
    );
    const pace = smoothedPaceFor(points, "run");
    expect(pace[1]).toBeCloseTo(1000 / (700 / 60), 3);
    expect(pace[2]).toBeCloseTo(1000 / (350 / 60), 3);
    expect(pace[3]).toBeCloseTo(1000 / (700 / 60), 3);
    // Dense samples 5 s apart, same window: the slow middle interval
    // averages in. Sample values are interval deltas, so 100/100/50/50
    // makes the third interval the slow one.
    const dense = sampleRouteFromSamplings(
      [
        sampling("distance", "2026-12-11T06:00:05Z", 100, "m"),
        sampling("distance", "2026-12-11T06:00:10Z", 100, "m"),
        sampling("distance", "2026-12-11T06:00:15Z", 50, "m"),
        sampling("distance", "2026-12-11T06:00:20Z", 50, "m"),
      ],
      "2026-12-11T06:00:00Z",
    );
    const densePace = smoothedPaceFor(dense, "run");
    const middle = densePace[3] as number;
    const rawMiddle = 1000 / (50 / 5);
    expect(middle).toBeLessThan(rawMiddle); // neighbors' faster pace pulled it down
    expect(middle).toBeGreaterThan(1000 / (100 / 5)); // but not below the fastest neighbor
  });
});

describe("smoothedPaceFor on a GPS route", () => {
  // One fix per second at the given speeds.
  const route = (speeds: number[]) =>
    speeds.map((speed_mps, seq) => ({
      seq,
      ts: new Date(Date.UTC(2026, 11, 11, 6, 0, seq)).toISOString(),
      lat: 35,
      lon: 139,
      speed_mps,
    }));

  test("one near-stationary fix does not distort the walk's pace", () => {
    const speeds = Array.from({ length: 120 }, () => 1.5);
    speeds[60] = 0.0001;
    const pace = smoothedPaceFor(route(speeds), "walk");
    expect(pace.every((value) => value != null && value < 700)).toBe(true);
  });

  test("a long stop leaves a gap instead of an extreme pace", () => {
    const speeds = Array.from({ length: 180 }, (_, i) =>
      i >= 60 && i < 120 ? 0.0001 : 1.5,
    );
    const pace = smoothedPaceFor(route(speeds), "walk");
    expect(pace[90]).toBeNull();
    expect(pace[10]).toBeCloseTo(1000 / 1.5);
    expect(pace[170]).toBeCloseTo(1000 / 1.5);
    expect(Math.max(...pace.map((value) => value ?? 0))).toBeLessThanOrEqual(
      1200,
    );
  });
});

describe("samplingElapsedChartFor", () => {
  test("anchors at the run's start and keeps exact values including zero", () => {
    const chart = samplingElapsedChartFor(
      [
        sampling("running_power", "2026-12-11T06:02:00Z", 210, "W"),
        sampling("running_power", "2026-12-11T06:01:00Z", 0, "W"),
        sampling("running_power", "2026-12-11T06:00:30Z", 185, "W"),
      ],
      "running_power",
      "2026-12-11T06:00:00Z",
    );
    expect(chart).not.toBeNull();
    expect(chart!.x).toEqual([0.5, 1, 2]);
    expect(chart!.values).toEqual([185, 0, 210]);
  });

  test("falls back to the first sample's ts without a start time", () => {
    const chart = samplingElapsedChartFor(
      [
        sampling("active_energy", "2026-12-11T06:01:00Z", 9.5, "kcal"),
        sampling("active_energy", "2026-12-11T06:03:00Z", 8.25, "kcal"),
      ],
      "active_energy",
    );
    expect(chart!.x).toEqual([0, 2]);
  });

  test("answers null for a series the run does not carry", () => {
    expect(
      samplingElapsedChartFor(
        [sampling("heart_rate", "2026-12-11T06:01:00Z", 150, "count/min")],
        "running_power",
      ),
    ).toBeNull();
    expect(samplingElapsedChartFor([], "stride_length")).toBeNull();
  });
});

describe("samplingUnitFor", () => {
  test("the samples' own unit wins over the catalog fallback", () => {
    expect(
      samplingUnitFor(
        [sampling("running_power", "2026-12-11T06:01:00Z", 190, "kJ")],
        "running_power",
        "W",
      ),
    ).toBe("kJ");
  });

  test("a unit-less or absent stream falls back", () => {
    expect(
      samplingUnitFor(
        [sampling("running_power", "2026-12-11T06:01:00Z", 190, "")],
        "running_power",
        "W",
      ),
    ).toBe("W");
    expect(samplingUnitFor([], "stride_length", "m")).toBe("m");
  });
});

describe("runSampleChartsFor", () => {
  test("builds panels only for the series the samples include", () => {
    const panels = runSampleChartsFor(
      [
        sampling("running_power", "2026-12-11T06:01:00Z", 190, "W"),
        sampling("active_energy", "2026-12-11T06:01:00Z", 9, "kJ"),
        sampling("heart_rate", "2026-12-11T06:01:00Z", 150, "count/min"),
      ],
      "2026-12-11T06:00:00Z",
    );
    expect(panels.map((panel) => panel.type)).toEqual([
      "running_power",
      "active_energy",
    ]);
    expect(panels[0].unit).toBe("W");
    expect(panels[0].caption).toBe(
      "Recorded running power samples (W), exact values",
    );
    // The energy panel names the unit its own samples carry, not the
    // catalog's default.
    expect(panels[1].unit).toBe("kJ");
    expect(panels[1].caption).toBe(
      "Recorded active energy samples (kJ), exact values",
    );
  });

  test("a stream without units falls back to the catalog default, caption included", () => {
    const panels = runSampleChartsFor([
      {
        id: "stride-1",
        sampling_type: "stride_length",
        ts: "2026-12-11T06:01:00Z",
        value: 1.1,
        unit: "",
      },
    ]);
    expect(panels).toHaveLength(1);
    expect(panels[0].unit).toBe("m");
    expect(panels[0].caption).toBe(
      "Recorded stride length samples (m), exact values",
    );
  });

  test("catalog covers power, stride and energy", () => {
    expect(RUN_SAMPLE_SERIES.map((def) => def.type)).toEqual([
      "running_power",
      "stride_length",
      "active_energy",
    ]);
  });
});

describe("paceCaptionFor", () => {
  test("says distance samples when a distance stream exists", () => {
    const caption = paceCaptionFor([
      sampling("heart_rate", "2026-12-11T06:01:00Z", 150, "count/min"),
      sampling("distance", "2026-12-11T06:01:00Z", 0.7, "km"),
    ]);
    expect(caption).toContain("distance samples");
    expect(caption).toContain("30 s rolling mean");
  });

  test("says speed samples for a speed-fed timeline", () => {
    const caption = paceCaptionFor([
      sampling("running_speed", "2026-12-11T06:01:00Z", 3.0, "m/s"),
    ]);
    expect(caption).toContain("speed samples");
  });
});
