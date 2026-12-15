import { describe, expect, it } from "vitest";
import type { ActivityRing, DailyPeriod } from "../../view-contracts/daily-view";
import { ringShape } from "../components/RingGauge";
import {
  axisLabel,
  figureValue,
  ringLegend,
  shortSeriesSummary,
  summaryFigures,
} from "./daily";

function period(overrides: Partial<DailyPeriod> = {}): DailyPeriod {
  return {
    label: "Sep 2026",
    period: "2026-09",
    days: 30,
    move: 100,
    exercise: 10,
    stand: 4,
    moveClosedPct: 20,
    steps: 9000,
    distance: 1.5,
    resting_hr: 61,
    hrv_sdnn: 48,
    ...overrides,
  };
}

function ring(overrides: Partial<ActivityRing> = {}): ActivityRing {
  return {
    label: "Move",
    value: 512,
    goal: 600,
    unit: "kcal",
    color: "var(--ring-move)",
    source: "recorded",
    goalAsOf: null,
    baseline: null,
    ...overrides,
  };
}

describe("almanac daily helpers", () => {
  it("figureValue groups numbers and dashes absent ones", () => {
    expect(figureValue(9000)).toBe("9,000");
    expect(figureValue(1.5, 1)).toBe("1.5");
    expect(figureValue(null)).toBe("—");
    expect(figureValue(Number.NaN)).toBe("—");
  });

  it("axisLabel shortens only day-grain labels", () => {
    expect(axisLabel("Sep 2026", "month")).toBe("Sep 2026");
    expect(axisLabel("2026", "year")).toBe("2026");
    expect(axisLabel("2026-09-14", "day")).toBe("9/14");
  });

  it("summaryFigures names the steps figure by the grain", () => {
    const monthly = summaryFigures([period()], "month");
    expect(monthly.empty).toBeUndefined();
    expect(monthly.figures[0].label).toBe("Latest period steps");
    const daily = summaryFigures([period()], "day");
    expect(daily.figures[0].label).toBe("Latest day steps");
  });

  it("summaryFigures lists the other signals the latest period recorded", () => {
    const { figures } = summaryFigures([period()], "month");
    expect(figures.map((figure) => figure.label)).toEqual([
      "Latest period steps",
      "Distance",
      "Move closure",
      "Resting HR",
    ]);
  });

  it("summaryFigures falls back to HRV when no resting HR is recorded", () => {
    const { figures } = summaryFigures(
      [period({ resting_hr: null })],
      "month",
    );
    expect(figures.at(-1)?.label).toBe("HRV (SDNN)");
  });

  it("summaryFigures says what the scope is missing instead of inventing a figure", () => {
    expect(summaryFigures([], "month").empty).toBe(
      "No pattern periods recorded in this scope.",
    );
    expect(summaryFigures([period({ steps: null })], "month").empty).toBe(
      "Steps unavailable for the latest period.",
    );
  });

  it("shortSeriesSummary states one and two periods in the shared wording", () => {
    expect(shortSeriesSummary([])).toBe("No periods recorded in this scope.");
    expect(shortSeriesSummary([period()])).toBe(
      "Single period recorded: Sep 2026 · 9,000 steps.",
    );
    expect(shortSeriesSummary([period(), period({ label: "Aug 2026", period: "2026-08" })])).toBe(
      "Two periods recorded: Sep 2026 (9,000 steps) and Aug 2026 (9,000 steps).",
    );
  });

  it("ringLegend words a goal, a carried goal and a median", () => {
    const shaped = ringShape(ring());
    expect(ringLegend(ring(), shaped)).toEqual({
      value: "512",
      reference: "/600 kcal",
      met: false,
    });
    const carried = ringShape(
      ring({ goalAsOf: "2026-09-10", value: 600, goal: 300 }),
    );
    expect(ringLegend(ring({ goalAsOf: "2026-09-10", value: 600, goal: 300 }), carried)).toEqual({
      value: "600",
      reference: "/300 kcal · goal from Sep 10",
      met: true,
    });
    const median = ringShape(
      ring({ goal: 0, source: "none", baseline: 120 }),
    );
    expect(ringLegend(ring({ goal: 0, source: "none", baseline: 120 }), median)).toEqual({
      value: "512",
      reference: "kcal · no goal recorded · vs your 28-day median 120 kcal",
      met: false,
    });
    const bare = ringShape(ring({ goal: 0, source: "none" }));
    expect(ringLegend(ring({ goal: 0, source: "none" }), bare).reference).toBe(
      "kcal · no goal recorded · no recent history",
    );
  });
});
