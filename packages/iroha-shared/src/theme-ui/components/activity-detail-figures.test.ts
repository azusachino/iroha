import { describe, expect, it } from "vitest";
import type { Activity } from "../../domain/activity";
import {
  activityEvidenceItems,
  activityMissingNote,
  activitySummaryItems,
  lapsPanelMeta,
} from "./activity-detail-figures";

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "a1",
    title: "Morning run",
    sport_type: "run",
    started_at: "2026-12-11T06:00:00Z",
    timezone: "Asia/Tokyo",
    distance_m: 4200,
    duration_s: 390,
    moving_time_s: 372,
    avg_hr: 155,
    max_hr: 165,
    avg_pace_s_per_km: 92.86,
    source_kind: "apple_health",
    first_raw_file_id: "raw",
    created_at: "2026-12-11T07:00:00Z",
    updated_at: "2026-12-11T07:00:00Z",
    ...overrides,
  };
}

describe("activity detail display helpers", () => {
  it("summary items carry the record's own values in reading order", () => {
    const items = activitySummaryItems({
      activity: activity(),
      swimming: false,
      sourceLabel: "Apple Health",
    });
    expect(items.map((item) => [item.label, item.value])).toEqual([
      ["Distance", "4.20 km"],
      ["Active time", "6:30"],
      ["Moving time", "6:12"],
      ["Average pace", "1:33 /km"],
      ["Average HR", "155 bpm"],
      ["Max HR", "165 bpm"],
      ["Source", "Apple Health"],
    ]);
    expect(items[0].detail).toBe("6:30 active");
    expect(items.slice(1).every((item) => item.detail === undefined)).toBe(
      true,
    );
  });

  it("a swimming record reads its pace per 100m from distance and duration", () => {
    const items = activitySummaryItems({
      activity: activity({ avg_pace_s_per_km: null }),
      swimming: true,
      sourceLabel: "Apple Health",
    });
    const pace = items.find((item) => item.label === "Pace / 100m");
    expect(pace?.value).toBe("0:09 /100m");
  });

  it("shows elapsed time only for a session that was paused", () => {
    const elapsed = (ended_at?: string) =>
      activitySummaryItems({
        activity: activity({ ended_at }),
        swimming: false,
        sourceLabel: "Apple Health",
      }).find((item) => item.label === "Elapsed time")?.value;
    expect(elapsed("2026-12-11T06:10:00Z")).toBe("10:00");
    // Rounding, not a pause.
    expect(elapsed("2026-12-11T06:06:32Z")).toBeUndefined();
    expect(elapsed()).toBeUndefined();
  });

  it("evidence has no moving time without a route to measure it", () => {
    expect(
      activityEvidenceItems({
        activity: activity({ moving_time_s: undefined }),
        samplesReady: true,
        sampleCount: 30,
        routeReady: true,
        routeCount: 0,
      }).map((item) => item.label),
    ).toEqual(["Samples", "Maximum HR", "Route points"]);
  });

  it("a record without distance leads with Duration and keeps Active time", () => {
    const items = activitySummaryItems({
      activity: activity({ distance_m: null, avg_pace_s_per_km: null }),
      swimming: false,
      sourceLabel: "Apple Health",
    });
    expect(items[0].label).toBe("Duration");
    expect(items[0].value).toBe("6:30");
    expect(items[0].detail).toBeUndefined();
    expect(items[1].label).toBe("Active time");
    expect(items.some((item) => item.label === "Average pace")).toBe(false);
  });

  it("a record without distance or duration falls back to a dashed Duration", () => {
    const items = activitySummaryItems({
      activity: activity({
        distance_m: null,
        duration_s: null,
        moving_time_s: null,
        avg_pace_s_per_km: null,
        avg_hr: null,
        max_hr: null,
      }),
      swimming: false,
      sourceLabel: "Apple Health",
    });
    expect(items[0]).toEqual({ label: "Duration", value: "—" });
    expect(items.map((item) => item.label)).toEqual(["Duration", "Source"]);
  });

  it("the page's derived distance stands in when the record carries none", () => {
    const items = activitySummaryItems({
      activity: activity({ distance_m: null }),
      derivedDistanceM: 4200,
      swimming: false,
      sourceLabel: "Apple Health",
    });
    expect(items[0].label).toBe("Distance");
    expect(items[0].value).toBe("4.20 km");
  });

  it("elevation joins only a thin summary", () => {
    const thick = activitySummaryItems({
      activity: activity({ elevation_gain_m: 42 }),
      swimming: false,
      sourceLabel: "Apple Health",
    });
    expect(thick.some((item) => item.label === "Elevation")).toBe(false);
    const thin = activitySummaryItems({
      activity: activity({
        avg_hr: null,
        max_hr: null,
        moving_time_s: null,
        avg_pace_s_per_km: null,
        elevation_gain_m: 42,
      }),
      swimming: false,
      sourceLabel: "Apple Health",
    });
    const elevation = thin.find((item) => item.label === "Elevation");
    expect(elevation?.value).toBe("42 m");
    expect(thin.map((item) => item.label)).toEqual([
      "Distance",
      "Active time",
      "Elevation",
      "Source",
    ]);
  });

  it("evidence items dash a stream that has not arrived", () => {
    const waiting = activityEvidenceItems({
      activity: activity(),
      samplesReady: false,
      sampleCount: 0,
      routeReady: true,
      routeCount: 3,
    });
    expect(waiting.map((item) => [item.label, item.value])).toEqual([
      ["Samples", "—"],
      ["Moving time", "6:12"],
      ["Maximum HR", "165 bpm"],
      ["Route points", "3"],
    ]);
    const ready = activityEvidenceItems({
      activity: activity(),
      samplesReady: true,
      sampleCount: 30,
      routeReady: false,
      routeCount: 0,
    });
    expect(ready[0].value).toBe("30");
    expect(ready[3].value).toBe("—");
  });

  it("the missing note names only what the record lacks", () => {
    expect(activityMissingNote(activity({ elevation_gain_m: 42 }))).toBeUndefined();
    expect(activityMissingNote(activity({ avg_hr: null, elevation_gain_m: 42 }))).toBe(
      "Average HR unavailable",
    );
    expect(activityMissingNote(activity())).toBe("Elevation unavailable");
    expect(activityMissingNote(activity({ avg_hr: null }))).toBe(
      "Average HR unavailable · Elevation unavailable",
    );
  });

  it("the laps provenance line says where the splits came from", () => {
    expect(lapsPanelMeta(false, false)).toBe("Measured intervals");
    expect(lapsPanelMeta(true, true)).toBe("Sample-derived intervals");
    expect(lapsPanelMeta(true, false)).toBe("Route-derived intervals");
  });
});
