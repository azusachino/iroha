import { describe, expect, it } from "vitest";
import type {
  ActivityRing,
  DailyPeriod,
} from "../../view-contracts/daily-view";
import {
  axisLabel,
  dailyStepsLabel,
  figureValue,
  ringDetail,
  shortSeriesSummary,
  summaryFigures,
} from "./daily-view-helpers";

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

describe("daily view helpers", () => {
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

  it("dailyStepsLabel names the band by the grain", () => {
    expect(dailyStepsLabel("day")).toBe("Latest day steps");
    expect(dailyStepsLabel("month")).toBe("Latest period steps");
    expect(dailyStepsLabel("year")).toBe("Latest period steps");
  });

  it("summaryFigures names the steps figure by the grain", () => {
    const monthly = summaryFigures([period()], "month");
    expect(monthly.empty).toBeUndefined();
    expect(monthly.figures[0].label).toBe("Latest period steps");
    expect(monthly.figures[0].unit).toBe("steps/d");
    const daily = summaryFigures([period()], "day");
    expect(daily.figures[0].label).toBe("Latest day steps");
    expect(daily.figures[0].unit).toBe("steps");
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
    const { figures } = summaryFigures([period({ resting_hr: null })], "month");
    expect(figures.at(-1)?.label).toBe("HRV (SDNN)");
  });

  // The literals are the focal band base 515c816d rendered with this
  // fixture (verified by the DOM parity probe), so the shared derivation
  // keeps Grapher's steps-null band byte-identical.
  it("summaryFigures keeps the non-steps figures when the latest steps are missing", () => {
    const { figures, empty } = summaryFigures(
      [
        period({
          steps: null,
          distance: 1.5,
          resting_hr: 54,
          moveClosedPct: null,
        }),
      ],
      "month",
    );
    expect(empty).toBe("Steps unavailable for the latest period.");
    expect(figures.map((figure) => figure.label)).toEqual([
      "Distance",
      "Resting HR",
    ]);
    expect(figures.map((figure) => figure.value)).toEqual([
      "1.5 km",
      "54.0 bpm",
    ]);
    expect(figures.every((figure) => figure.sub === "Sep 2026")).toBe(true);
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
    expect(
      shortSeriesSummary([
        period(),
        period({ label: "Aug 2026", period: "2026-08" }),
      ]),
    ).toBe(
      "Two periods recorded: Sep 2026 (9,000 steps) and Aug 2026 (9,000 steps).",
    );
  });

  it("ringDetail words a goal, a carried goal, a median and the absence", () => {
    expect(ringDetail(ring(), "goal")).toBe("/600 kcal");
    // The carried goal's date no longer surfaces (owner decision 2026-12-15,
    // ADR-0014 amendment); the wording is identical to a fresh goal.
    expect(ringDetail(ring({ goalAsOf: "2026-09-10" }), "goal")).toBe(
      "/600 kcal",
    );
    expect(
      ringDetail(ring({ goal: 0, source: "none", baseline: 120 }), "baseline"),
    ).toBe("kcal · no goal recorded · vs your 28-day median 120 kcal");
    expect(ringDetail(ring({ goal: 0, source: "none" }), "none")).toBe(
      "kcal · no goal recorded · no recent history",
    );
  });
});
