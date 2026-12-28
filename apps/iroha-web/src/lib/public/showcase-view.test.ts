import { describe, expect, it } from "vitest";
import { selectedYearRunningTotalsFor } from "./showcase-view";
import type { Activity } from "./types";

const activity = (fields: Partial<Activity>): Activity => ({
  id: "a",
  sport_type: "run",
  title: "",
  started_at: "2026-03-01T08:00:00Z",
  timezone: "Asia/Tokyo",
  ...fields,
});

describe("the year's running totals", () => {
  it("sums only the selected year's runs", () => {
    const totals = selectedYearRunningTotalsFor(
      [
        activity({ distance_m: 5000 }),
        activity({ sport_type: "trail_run", distance_m: 3000 }),
        activity({ sport_type: "walk", distance_m: 2000 }),
        activity({ sport_type: "ride", distance_m: 40000 }),
        activity({ started_at: "2025-03-01T08:00:00Z", distance_m: 7000 }),
      ],
      "2026",
    );
    expect(totals.distance_m).toBe(8000);
    expect(totals.activity_count).toBe(2);
  });
});
