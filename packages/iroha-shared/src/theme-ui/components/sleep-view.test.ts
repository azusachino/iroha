import { describe, expect, it } from "vitest";
import type { SleepAggregateBucket, SleepSession } from "../../domain/sleep";
import {
  NIGHT_CHART_MIN_POINTS,
  hasRecordedNights,
  reversedSessions,
  sleepEmptyNotes,
  sleepPrimaryMetric,
  sleepSecondaryItems,
  sleepShortSeriesSummary,
  sleepStageSplits,
} from "./sleep-view";

const session = (overrides: Partial<SleepSession> = {}): SleepSession => ({
  id: "s1",
  wake_date: "2026-08-14",
  started_at: "2026-08-13T22:00:00Z",
  ended_at: "2026-08-14T06:00:00Z",
  time_in_bed_s: 28800,
  asleep_s: 25200,
  efficiency: 0.875,
  is_main_sleep: true,
  core_s: 18000,
  deep_s: 3600,
  rem_s: 3600,
  awake_s: 3600,
  unspecified_s: 0,
  source: "synthetic",
  first_raw_file_id: "raw-1",
  created_at: "2026-10-01T12:00:00Z",
  updated_at: "2026-10-01T12:00:00Z",
  ...overrides,
});

const bucket = (
  overrides: Partial<SleepAggregateBucket> = {},
): SleepAggregateBucket => ({
  period: "2026-08",
  session_count: 4,
  main_sleep_count: 3,
  nap_count: 1,
  observed_wake_dates: 3,
  average_asleep_s: 25200,
  average_time_in_bed_s: 28800,
  average_efficiency: 0.875,
  core_s: 18000,
  deep_s: 3600,
  rem_s: 3600,
  awake_s: 3600,
  unspecified_s: 0,
  ...overrides,
});

describe("sleepStageSplits", () => {
  it("reads each stage's share in the bucket's order and skips empty stages", () => {
    expect(sleepStageSplits(bucket())).toEqual([
      "Deep 14%",
      "REM 14%",
      "Core 71%",
    ]);
    expect(sleepStageSplits(bucket({ deep_s: 0, rem_s: 0 }))).toEqual([
      "Core 100%",
    ]);
  });

  it("reads the same for a month as for a year of identical nights", () => {
    expect(
      sleepStageSplits(
        bucket({ deep_s: 3600 * 12, rem_s: 3600 * 12, core_s: 18000 * 12 }),
      ),
    ).toEqual(sleepStageSplits(bucket()));
  });

  it("reads nothing without a summary", () => {
    expect(sleepStageSplits(null)).toEqual([]);
    expect(sleepStageSplits(undefined)).toEqual([]);
  });
});

describe("sleepPrimaryMetric", () => {
  it("formats the average and counts the recorded main sleeps", () => {
    expect(sleepPrimaryMetric(25200, bucket({ main_sleep_count: 1 }))).toEqual({
      label: "Average main sleep",
      value: "7:00:00",
      detail: "1 main sleep",
    });
    expect(sleepPrimaryMetric(25200, bucket())).toEqual({
      label: "Average main sleep",
      value: "7:00:00",
      detail: "3 main sleeps",
    });
  });

  it("reads the dash with no provenance when nothing was recorded", () => {
    expect(sleepPrimaryMetric(null, null)).toEqual({
      label: "Average main sleep",
      value: "—",
      detail: undefined,
    });
    expect(sleepPrimaryMetric(null, bucket({ main_sleep_count: 0 }))).toEqual({
      label: "Average main sleep",
      value: "—",
      detail: undefined,
    });
  });
});

describe("sleepSecondaryItems", () => {
  it("shows efficiency, the session count with its split, and the stage splits", () => {
    const items = sleepSecondaryItems(
      0.875,
      bucket(),
      sleepStageSplits(bucket()),
    );
    expect(items).toEqual([
      { label: "Average efficiency", value: "88%" },
      {
        label: "Recorded sessions",
        value: "4",
        detail: "3 main · 1 nap",
      },
      {
        label: "Stage splits",
        value: "Deep 14%",
        detail: "REM 14% · Core 71%",
      },
    ]);
  });

  it("omits absent facts and the nap detail when no nap was recorded", () => {
    expect(sleepSecondaryItems(null, null, [])).toEqual([]);
    expect(
      sleepSecondaryItems(
        0.9,
        bucket({ nap_count: 0 }),
        sleepStageSplits(bucket({ nap_count: 0 })),
      ).find((item) => item.label === "Recorded sessions")?.detail,
    ).toBeUndefined();
    expect(
      sleepSecondaryItems(0.9, bucket(), ["Core 100%"]).find(
        (item) => item.label === "Stage splits",
      )?.detail,
    ).toBeUndefined();
  });
});

describe("sleepEmptyNotes", () => {
  it("names every missing figure", () => {
    expect(sleepEmptyNotes(null, null, null)).toEqual([
      "Main sleep duration unavailable",
      "Efficiency unavailable",
    ]);
    expect(sleepEmptyNotes(null, null, bucket({ session_count: 0 }))).toEqual([
      "Main sleep duration unavailable",
      "Efficiency unavailable",
      "No sleep sessions recorded",
    ]);
    expect(
      sleepEmptyNotes(25200, 0.875, bucket({ deep_s: 0, rem_s: 0, core_s: 0 })),
    ).toEqual(["No sleep stage splits recorded"]);
    expect(sleepEmptyNotes(25200, 0.875, bucket())).toEqual([]);
  });
});

describe("sleepShortSeriesSummary", () => {
  it("sentences one and two nights and draws nothing for more", () => {
    expect(sleepShortSeriesSummary([session({ efficiency: 0.875 })])).toBe(
      "Single night recorded: 2026-08-14 · 7:00:00 asleep (88% efficiency).",
    );
    expect(
      sleepShortSeriesSummary([
        session(),
        session({ id: "s2", wake_date: "2026-08-15", asleep_s: 21600 }),
      ]),
    ).toBe(
      "Two nights recorded: 2026-08-14 (7:00:00) and 2026-08-15 (6:00:00).",
    );
    expect(sleepShortSeriesSummary([session(), session(), session()])).toBe("");
  });
});

describe("reversedSessions and hasRecordedNights", () => {
  it("reads newest-first without touching the caller's array", () => {
    const sessions = [session({ id: "a" }), session({ id: "b" })];
    expect(reversedSessions(sessions).map((row) => row.id)).toEqual(["b", "a"]);
    expect(sessions.map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("counts a scope as recorded on any of its three signals", () => {
    expect(hasRecordedNights([], null, null)).toBe(false);
    expect(hasRecordedNights([], null, bucket({ session_count: 0 }))).toBe(
      false,
    );
    expect(hasRecordedNights([session()], null, null)).toBe(true);
    expect(hasRecordedNights([], 25200, null)).toBe(true);
    expect(hasRecordedNights([], null, bucket({ session_count: 1 }))).toBe(
      true,
    );
  });

  it("pins the chart's minimum series length", () => {
    expect(NIGHT_CHART_MIN_POINTS).toBe(3);
  });
});
