import { describe, expect, it } from "vitest";
import { aggToDisp, dayToDisp, type Gran } from "./patterns-table";
import type { DailyAggregateBucket, DailyRing, DailyRow } from "$lib/api";

const ring = (overrides: Partial<DailyRing> = {}): DailyRing => ({
  move_kcal: 285,
  move_goal_kcal: 300,
  move_goal_source: "recorded",
  exercise_min: 10,
  exercise_goal_min: 30,
  exercise_goal_source: "none",
  stand_hours: 4,
  stand_goal_hours: 0,
  stand_goal_source: "none",
  ...overrides,
});

const day = (ringValue: DailyRing | null): DailyRow => ({
  id: "synthetic",
  day: "2026-09-14",
  ring: ringValue,
  source: "synthetic",
  first_raw_file_id: "raw",
  created_at: "2026-09-14T12:00:00Z",
  updated_at: "2026-09-14T12:00:00Z",
});

const bucket = (
  overrides: Partial<DailyAggregateBucket> = {},
): DailyAggregateBucket => ({
  period: "2026-09-01T00:00:00Z",
  days: 30,
  move_kcal_avg: 400,
  exercise_min_avg: 20,
  stand_hours_avg: 8,
  move_closed_pct: 60,
  metrics: [],
  ...overrides,
});

describe("day grain Move progress", () => {
  it("shows the day's actual progress toward its goal, not a binary 0/100", () => {
    // 285 of 300 kcal: a 95% day used to read "0% closed" and drop off the
    // trend chart at day grain.
    expect(dayToDisp(day(ring())).moveClosedPct).toBeCloseTo(95);
  });

  it("keeps an over-achieved day above 100", () => {
    expect(dayToDisp(day(ring({ move_kcal: 600 }))).moveClosedPct).toBeCloseTo(
      200,
    );
  });

  it("rounds a fractional progress to a whole percent", () => {
    // 200 of 300 kcal is 66.66..%; the tooltip and chart data table read
    // 67%, never a raw float.
    expect(dayToDisp(day(ring({ move_kcal: 200 }))).moveClosedPct).toBe(67);
  });

  it("reads null when the day carries no Move goal", () => {
    expect(
      dayToDisp(day(ring({ move_goal_kcal: 0 }))).moveClosedPct,
    ).toBeNull();
    expect(dayToDisp(day(null)).moveClosedPct).toBeNull();
  });
});

describe("aggregate buckets keep zeros, nulls and closure apart", () => {
  it.each<[Gran]>([["month"], ["year"]])(
    "passes a real 0 average through as 0 (%s)",
    (gran) => {
      const disp = aggToDisp(
        bucket({ move_kcal_avg: 0, exercise_min_avg: 0, stand_hours_avg: 0 }),
        gran,
      );
      expect(disp.move).toBe(0);
      expect(disp.exercise).toBe(0);
      expect(disp.stand).toBe(0);
    },
  );

  it("passes a null average through as null", () => {
    const disp = aggToDisp(
      bucket({
        move_kcal_avg: null,
        exercise_min_avg: null,
        stand_hours_avg: null,
      }),
      "month",
    );
    expect(disp.move).toBeNull();
    expect(disp.exercise).toBeNull();
    expect(disp.stand).toBeNull();
  });

  it("takes closure from the backend's goal-bearing denominator alone", () => {
    // A period with no goal-bearing day reports null closure even though it
    // observed a move average; a real 0% share stays 0.
    expect(
      aggToDisp(bucket({ move_closed_pct: null, move_kcal_avg: 400 }), "month")
        .moveClosedPct,
    ).toBeNull();
    expect(
      aggToDisp(bucket({ move_closed_pct: 0 }), "month").moveClosedPct,
    ).toBe(0);
    expect(
      aggToDisp(bucket({ move_closed_pct: 42.6 }), "month").moveClosedPct,
    ).toBe(43);
  });
});
