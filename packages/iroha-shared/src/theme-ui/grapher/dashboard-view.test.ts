import { describe, expect, it } from "vitest";
import { dashboardView, type DashboardPeriod } from "./dashboard-view";

const totals = {
  activity_count: 3,
  distance_m: 6000,
  distance_known_count: 3,
  distance_unknown_count: 0,
  duration_s: 3600,
  elevation_gain_m: 0,
};

// One record of each kind in every ring: the last 6, 12 and 24 months.
const months = ["2026-12", "2026-01", "2025-01"];

const view = (period: DashboardPeriod, streak = "0 days") =>
  dashboardView({
    period,
    summary: {
      totals,
      by_year: [],
      by_month: months.map((key) => ({ ...totals, key, activity_count: 1 })),
      by_sport: [{ ...totals, key: "run" }],
    },
    activeDays: [
      { day: "2026-12-01", activity_count: 1 },
      { day: "2026-01-15", activity_count: 1 },
      { day: "2025-01-15", activity_count: 1 },
    ],
    sportsByMonth: [
      { month: "2026-12", sport: "run", activity_count: 1 },
      { month: "2026-01", sport: "walk", activity_count: 2 },
      { month: "2025-01", sport: "run", activity_count: 4 },
    ],
    heatmapEndDay: "2026-12-28",
    streak,
    sleepMonths: [
      { month: "2026-12", night_count: 1, asleep_s: 28800 },
      { month: "2026-01", night_count: 3, asleep_s: 64800 },
    ],
    sleepLoading: false,
    sleepError: null,
    mediaAggregates: {
      totals: {
        item_count: 57,
        completed_count: 6,
        current_completed_count: 6,
        this_year_completed: 3,
        average_rating: 0,
      },
      completions_by_year: [],
      completions_by_month: months.map((month, i) => ({ month, count: i + 1 })),
      score_distribution: [],
      type_split: [],
    },
    mediaLoading: false,
    mediaError: null,
    routes: null,
  });

const values = (period: DashboardPeriod) =>
  view(period).secondaryItems.map((item) => item.value);

describe("dashboardView's period", () => {
  it("filters every band figure to the selected months", () => {
    expect(values(6)).toEqual(["1 day", "8 h 00 min", "1"]);
    // The night average is weighted by nights, not by months.
    expect(values(12)).toEqual(["2 days", "6 h 30 min", "3"]);
    expect(values(24)).toEqual(["3 days", "6 h 30 min", "6"]);
  });

  it("counts sports inside the window, largest first", () => {
    expect(view(6).sports).toEqual([{ key: "run", activity_count: 1 }]);
    expect(view(12).sports.map((sport) => sport.key)).toEqual(["walk", "run"]);
    expect(view(24).sports[0]).toEqual({ key: "run", activity_count: 5 });
  });

  it("keeps the calendar's count on its own 365 days", () => {
    expect(view(6).calendarActiveDayCount).toBe(2);
    expect(view(24).calendarActiveDayCount).toBe(2);
  });

  it("notes a live streak beside the period's active days", () => {
    expect(view(6, "3 days").secondaryItems[0].detail).toBe(
      "Active days · current streak 3 days",
    );
  });
});
