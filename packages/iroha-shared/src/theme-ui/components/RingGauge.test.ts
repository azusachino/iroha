import { describe, expect, it } from "vitest";
import { activityRings, ringShape, segmentedDash } from "./RingGauge";
import type { DailyRing } from "../../domain/daily";

const ring = (overrides: Partial<DailyRing> = {}): DailyRing => ({
  move_kcal: 100,
  move_goal_kcal: 0,
  move_goal_source: "none",
  exercise_min: 10,
  exercise_goal_min: 0,
  exercise_goal_source: "none",
  stand_hours: 4,
  stand_goal_hours: 0,
  stand_goal_source: "none",
  ...overrides,
});

describe("ringShape", () => {
  it("scales against a recorded goal and closes at 100 percent", () => {
    const shape = ringShape({
      label: "Move",
      value: 300,
      goal: 300,
      unit: "kcal",
      color: "var(--ring-move)",
      source: "recorded",
    });
    expect(shape.mode).toBe("goal");
    expect(shape.pct).toBe(100);
    expect(shape.closed).toBe(true);
    expect(shape.dash).toBeNull();
  });

  it("carries a goal as a plain goal arc", () => {
    const shape = ringShape({
      label: "Move",
      value: 150,
      goal: 300,
      unit: "kcal",
      color: "var(--ring-move)",
      source: "carried",
      goalAsOf: "2026-11-07",
    });
    expect(shape.mode).toBe("goal");
    expect(shape.pct).toBe(50);
    expect(shape.closed).toBe(false);
    expect(shape.dash).toBeNull();
  });

  it("scales a goal-less ring against its median and never closes it", () => {
    const shape = ringShape({
      label: "Move",
      value: 250,
      goal: 0,
      unit: "kcal",
      color: "var(--ring-move)",
      source: "baseline",
      baseline: 100,
    });
    expect(shape.mode).toBe("baseline");
    expect(shape.pct).toBe(100);
    expect(shape.closed).toBe(false);
    expect(shape.dash).not.toBeNull();
  });

  it("draws no arc when there is neither a goal nor a median", () => {
    const shape = ringShape({
      label: "Move",
      value: 900,
      goal: 0,
      unit: "kcal",
      color: "var(--ring-move)",
      source: "none",
    });
    expect(shape.mode).toBe("none");
    expect(shape.pct).toBe(0);
    expect(shape.dash).toBeNull();
  });
});

describe("segmentedDash", () => {
  const numbers = (dash: string) => dash.split(" ").map(Number);

  it("paints dashes up to the value and one gap to the end", () => {
    // Two 1.6-unit dashes fill 3.2 exactly, then a zero-length closing dash
    // and the 96.8-unit tail gap.
    expect(segmentedDash(3.2)).toBe("1.6 1.6 0 96.8");
    expect(segmentedDash(3.3)).toBe("1.6 1.6 0.1 96.7");
  });

  it("keeps the dash list one circumference long for any value", () => {
    for (const pct of [0, 0.5, 3.2, 17, 42.5, 99, 100]) {
      const total = numbers(segmentedDash(pct)).reduce(
        (sum, value) => sum + value,
        0,
      );
      expect(total, `dash list for ${pct}%`).toBeCloseTo(100, 6);
    }
  });

  it("ends on a gap so no dash is painted past the value", () => {
    for (const pct of [1, 12.5, 50, 87]) {
      const segments = numbers(segmentedDash(pct));
      // Odd indices are gaps; the final entry is always one of them.
      expect((segments.length - 1) % 2, `parity for ${pct}%`).toBe(1);
      expect(segments.at(-1)).toBeCloseTo(100 - pct, 6);
    }
  });
});

describe("activityRings", () => {
  it("passes each ring's values and goal provenance through", () => {
    const rings = activityRings(
      ring({
        move_kcal: 420,
        move_goal_kcal: 400,
        move_goal_source: "carried",
        move_goal_as_of: "2026-11-07",
        stand_hours: 9,
        stand_baseline_hours: 8,
        stand_goal_source: "baseline",
      }),
    );
    expect(rings.map((item) => item.label)).toEqual([
      "Move",
      "Exercise",
      "Stand",
    ]);
    expect(rings[0].goalAsOf).toBe("2026-11-07");
    expect(rings[0].source).toBe("carried");
    expect(rings[2].source).toBe("baseline");
    expect(rings[2].baseline).toBe(8);
    expect(rings[1].baseline).toBeNull();
  });
});
