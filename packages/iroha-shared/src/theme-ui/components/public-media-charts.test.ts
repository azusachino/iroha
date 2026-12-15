import { describe, expect, it } from "vitest";
import type { PublicMediaEntry } from "../../domain/public-media";
import {
  mediaFamilyStats,
  mediaFormatSplit,
  mediaScoreBars,
  monthlyMediaCompletions,
  yearlyMediaTotals,
} from "./public-media-charts";

function entry(overrides: Partial<PublicMediaEntry>): PublicMediaEntry {
  return {
    id: "m1",
    title: "A title",
    format: "anime_season",
    status: "completed",
    progress_units: null,
    progress_total: null,
    ...overrides,
  };
}

describe("monthlyMediaCompletions", () => {
  it("always returns twelve points labelled by month", () => {
    const { points, yearOnly } = monthlyMediaCompletions([], "2026");
    expect(points).toHaveLength(12);
    expect(points[0].label).toBe("01");
    expect(points[11].label).toBe("12");
    expect(points.every(({ count }) => count === 0)).toBe(true);
    expect(yearOnly).toBe(0);
  });

  it("counts completed entries with a completed basis at day and month precision", () => {
    const { points } = monthlyMediaCompletions(
      [
        entry({
          date: "2026-03-04",
          date_basis: "completed",
          date_precision: "day",
        }),
        // A month date carries a representative first day; the bars place it
        // in its month, never on the day it did not state.
        entry({
          id: "m2",
          date: "2026-05-01",
          date_basis: "completed",
          date_precision: "month",
        }),
        entry({
          id: "m3",
          date: "2026-05-01",
          date_basis: "completed",
          date_precision: "month",
        }),
      ],
      "2026",
    );
    expect(points[2].count).toBe(1);
    expect(points[4].count).toBe(2);
    expect(points.filter(({ count }) => count > 0)).toHaveLength(2);
  });

  it("counts year-precision completions in the note, not the bars", () => {
    const { points, yearOnly } = monthlyMediaCompletions(
      [
        entry({
          date: "2026-01-01",
          date_basis: "completed",
          date_precision: "year",
        }),
        entry({
          id: "m2",
          date: "2026-06-02",
          date_basis: "completed",
          date_precision: "day",
        }),
      ],
      "2026",
    );
    expect(yearOnly).toBe(1);
    expect(points.filter(({ count }) => count > 0)).toEqual([
      { label: "06", count: 1 },
    ]);
  });

  it("ignores started and logged bases, other statuses and other years", () => {
    const { points, yearOnly } = monthlyMediaCompletions(
      [
        entry({
          status: "in_progress",
          date: "2026-03-04",
          date_basis: "completed",
          date_precision: "day",
        }),
        entry({
          date: "2026-03-04",
          date_basis: "started",
          date_precision: "day",
        }),
        entry({
          date: "2026-03-04",
          date_basis: "list_updated",
          date_precision: "day",
        }),
        entry({
          date: "2025-03-04",
          date_basis: "completed",
          date_precision: "day",
        }),
        // An undated entry is filed nowhere.
        entry({ date: null, date_basis: null, date_precision: null }),
      ],
      "2026",
    );
    expect(points.every(({ count }) => count === 0)).toBe(true);
    expect(yearOnly).toBe(0);
  });

  it("accepts a day-precision finished_at from a payload before the basis field", () => {
    const { points } = monthlyMediaCompletions(
      [entry({ finished_at: "2026-07-30T00:00:00Z" })],
      "2026",
    );
    expect(points[6].count).toBe(1);
  });
});

describe("mediaFormatSplit", () => {
  it("labels formats through the shared taxonomy helper", () => {
    const split = mediaFormatSplit([
      entry({ format: "anime_season" }),
      entry({ format: "movie", id: "m2" }),
      entry({ format: "one_shot", id: "m3" }),
      entry({ format: "unknown_kind", id: "m4" }),
    ]);
    expect(split.map(({ label }) => label)).toEqual([
      "Anime",
      "Movie",
      "One-shot",
      "unknown kind",
    ]);
    expect(split.every(({ count }) => count === 1)).toBe(true);
  });

  it("orders most common first and breaks ties by label", () => {
    const split = mediaFormatSplit([
      entry({ format: "movie", id: "m1" }),
      entry({ format: "movie", id: "m2" }),
      entry({ format: "anime_season", id: "m3" }),
      entry({ format: "ona", id: "m4" }),
      entry({ format: "ona", id: "m5" }),
      entry({ format: "ova", id: "m6" }),
    ]);
    expect(split).toEqual([
      { label: "Movie", count: 2 },
      { label: "ONA", count: 2 },
      { label: "Anime", count: 1 },
      { label: "OVA", count: 1 },
    ]);
  });

  it("is empty for no entries", () => {
    expect(mediaFormatSplit([])).toEqual([]);
  });
});

describe("mediaScoreBars", () => {
  it("returns ten labelled bars from a full bucket array", () => {
    const bars = mediaScoreBars([0, 2, 0, 0, 1, 0, 0, 0, 0, 3]);
    expect(bars).toHaveLength(10);
    expect(bars?.[1]).toEqual({ label: "1–2", count: 2 });
    expect(bars?.[9]).toEqual({ label: "9–10", count: 3 });
  });

  it("is null when the field is absent or malformed", () => {
    expect(mediaScoreBars(undefined)).toBeNull();
    expect(mediaScoreBars([])).toBeNull();
    expect(mediaScoreBars([1, 2, 3])).toBeNull();
  });
});

describe("yearlyMediaTotals", () => {
  it("reads one family's counts per year, oldest first", () => {
    const totals = yearlyMediaTotals(
      [
        { year: 2026, activities: 3, books: 1, anime: 4, games: 2, manga: 0 },
        { year: 2024, activities: 0, books: 0, anime: 1, games: 0, manga: 0 },
        { year: 2025, activities: 1, books: 2, anime: 7, games: 0, manga: 9 },
      ],
      "anime",
    );
    expect(totals).toEqual([
      { year: "2024", count: 1 },
      { year: "2025", count: 7 },
      { year: "2026", count: 4 },
    ]);
  });

  it("drops years the family has no count for", () => {
    const totals = yearlyMediaTotals([{ year: 2026, anime: 0 }], "podcasts");
    expect(totals).toEqual([]);
  });
});

describe("mediaFamilyStats", () => {
  it("counts the selected year's entries by status", () => {
    const stats = mediaFamilyStats(
      [
        entry({ id: "m1", status: "completed" }),
        entry({ id: "m2", status: "in_progress" }),
        entry({ id: "m3", status: "in_progress" }),
      ],
      [],
      "anime",
    );
    expect(stats).toEqual({
      titles: 3,
      completed: 1,
      inProgress: 2,
      filed: 0,
    });
  });

  it("sums the family's filed counts over the published years, like the yearly chart", () => {
    const stats = mediaFamilyStats(
      [entry({})],
      [
        { year: 2025, activities: 1, books: 2, anime: 7, games: 0, manga: 9 },
        { year: 2026, activities: 2, books: 1, anime: 3, games: 5, manga: 0 },
      ],
      "anime",
    );
    expect(stats.filed).toBe(10);
  });

  it("ignores rows the yearly chart would drop", () => {
    const stats = mediaFamilyStats([], [{ year: 2026, anime: 0 }], "podcasts");
    expect(stats.filed).toBe(0);
  });
});
