import { describe, expect, it } from "vitest";
import type { PublicMetaYear } from "@iroha/shared/domain/public-activity";
import {
  displayActivityTitle,
  familiesWithRecords,
  isNonDistanceSport,
  isSystemSportTitle,
  populationCaption,
  summarizePublicActivities,
} from "./showcase-helpers";
import type { Activity } from "./types";

const year = (
  value: number,
  counts: Partial<Omit<PublicMetaYear, "year">> = {},
): PublicMetaYear => ({
  year: value,
  activities: 0,
  books: 0,
  anime: 0,
  games: 0,
  manga: 0,
  ...counts,
});

const activity = (fields: Partial<Activity>): Activity => ({
  id: "a",
  sport_type: "run",
  title: "",
  started_at: "2026-03-01T08:00:00Z",
  timezone: "Asia/Tokyo",
  ...fields,
});

describe("familiesWithRecords", () => {
  it("reports a family that has a record in any year", () => {
    const families = familiesWithRecords({
      years: [
        year(2026, { activities: 104, books: 3, games: 0 }),
        year(2025, { anime: 2 }),
      ],
    });
    expect(families.has("anime")).toBe(true);
    expect(families.has("books")).toBe(true);
    expect(families.has("manga")).toBe(false);
  });

  it("counts an undated record as a record for its family", () => {
    // The live archive's games are all undated: no year reports one, so only
    // meta.undated can keep the Games tab.
    const families = familiesWithRecords({
      years: [year(2026, { activities: 104 })],
      undated: { books: 0, anime: 40, games: 13, manga: 366 },
    });
    expect(families.has("games")).toBe(true);
    expect(families.has("manga")).toBe(true);
    expect(families.has("books")).toBe(false);
  });

  it("reports no family when the index reports no record at all", () => {
    // The Games tab of the live archive: 0 in every year 2020-2026.
    const families = familiesWithRecords({
      years: [year(2026, { activities: 104 })],
    });
    expect(families.has("games")).toBe(false);
    expect(familiesWithRecords({ years: [] }).size).toBe(0);
    expect(familiesWithRecords(undefined).size).toBe(0);
  });
});

describe("a public activity's title", () => {
  it("treats the provider's own name for the sport as no title at all", () => {
    expect(isSystemSportTitle("CardioDance", "cardio_dance")).toBe(true);
    expect(isSystemSportTitle("Elliptical", "elliptical")).toBe(true);
    expect(isSystemSportTitle("Running", "run")).toBe(true);
    expect(isSystemSportTitle("Swimming", "swim")).toBe(true);
    expect(isSystemSportTitle("", "run")).toBe(true);
  });

  it("keeps a custom title verbatim", () => {
    expect(isSystemSportTitle("Sunday loop", "run")).toBe(false);
    expect(isSystemSportTitle("Riverside tempo", "cardio_dance")).toBe(false);
    expect(displayActivityTitle(activity({ title: "Sunday loop" }))).toBe(
      "Sunday loop",
    );
  });

  it("shows the shared taxonomy's label instead of a device title", () => {
    expect(
      displayActivityTitle(
        activity({ sport_type: "cardio_dance", title: "CardioDance" }),
      ),
    ).toBe("Cardio Dance");
    expect(
      displayActivityTitle(activity({ sport_type: "run", title: "Running" })),
    ).toBe("Run");
    // An untitled record still names its sport rather than showing an em dash.
    expect(
      displayActivityTitle(activity({ sport_type: "elliptical", title: "" })),
    ).toBe("Elliptical");
  });
});

describe("moving and elapsed time", () => {
  it("sums one field per total and counts the moving population", () => {
    const totals = summarizePublicActivities([
      // A phone-recorded workout: both quantities are present.
      activity({
        id: "moving",
        distance_m: 5000,
        duration_s: 3600,
        moving_time_s: 3000,
      }),
      // A gym record: elapsed only, so it must not land in moving time.
      activity({
        id: "gym",
        sport_type: "elliptical",
        duration_s: 1800,
      }),
    ]);
    expect(totals.duration_s).toBe(5400);
    expect(totals.duration_known_count).toBe(2);
    expect(totals.moving_time_s).toBe(3000);
    expect(totals.moving_time_known_count).toBe(1);
    expect(
      populationCaption(totals.moving_time_known_count, 2, "Moving time"),
    ).toBe("Moving time for 1 of 2 activities");
  });

  it("says nothing when a total covers every record", () => {
    expect(populationCaption(2, 2, "Elapsed time")).toBeUndefined();
    expect(populationCaption(0, 0, "Elapsed time")).toBeUndefined();
  });
});

describe("distance sports", () => {
  it("reads the shared taxonomy instead of a second list", () => {
    expect(isNonDistanceSport("run", 5000)).toBe(false);
    expect(isNonDistanceSport("cardio_dance", 0)).toBe(true);
    expect(isNonDistanceSport("elliptical", undefined)).toBe(true);
  });
});
