import { describe, expect, it } from "vitest";
import { formatMediaProgress, toMediaRows } from "./media";

describe("formatMediaProgress", () => {
  it("shows units over total when both are present", () => {
    expect(formatMediaProgress(12, 24)).toBe("12/24");
  });
  it("shows bare units when the total is unknown", () => {
    expect(formatMediaProgress(7, null)).toBe("7");
  });
  it("never invents 0/0 for a title with no unit", () => {
    expect(formatMediaProgress(null, null)).toBeNull();
    expect(formatMediaProgress(0, 0)).toBeNull();
    expect(formatMediaProgress(0, null)).toBeNull();
  });
});

describe("toMediaRows", () => {
  it("labels format and status and prefers the finish date", () => {
    const [row] = toMediaRows([
      {
        id: "a",
        title: "Frieren",
        format: "anime_season",
        status: "completed",
        progress_units: 28,
        progress_total: 28,
        started_at: "2026-01-02T00:00:00Z",
        finished_at: "2026-03-04T00:00:00Z",
      },
    ]);
    expect(row).toMatchObject({
      format: "Anime season",
      status: "Completed",
      progress: "28/28",
      date: "2026-03-04",
      dateLabel: "Finished",
    });
  });
  it("renders the contract's OVA and ONA formats as acronyms", () => {
    const rows = toMediaRows([
      {
        id: "o",
        title: "Side story",
        format: "ova",
        status: "completed",
        progress_units: null,
        progress_total: null,
      },
      {
        id: "n",
        title: "Web series",
        format: "ona",
        status: "completed",
        progress_units: null,
        progress_total: null,
      },
    ]);
    expect(rows.map(({ format }) => format)).toEqual(["OVA", "ONA"]);
  });
  it("falls back to the start date, then to none, and tolerates unknown formats", () => {
    const rows = toMediaRows([
      {
        id: "g",
        title: "Hades",
        format: "game",
        status: "in_progress",
        progress_units: null,
        progress_total: null,
        started_at: "2026-02-01T00:00:00Z",
      },
      {
        id: "x",
        title: "Odd",
        format: "visual_novel",
        status: "completed",
        progress_units: null,
        progress_total: null,
        finished_at: "not-a-date",
      },
    ]);
    expect(rows[0]).toMatchObject({
      progress: null,
      date: "2026-02-01",
      dateLabel: "Started",
    });
    expect(rows[1]).toMatchObject({
      format: "Visual novel",
      date: null,
      dateLabel: null,
    });
  });
});
