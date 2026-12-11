import { describe, expect, it } from "vitest";
import {
  PUBLIC_COVER_HEIGHT,
  PUBLIC_COVER_WIDTH,
  publicCoverImage,
} from "@iroha/shared/domain/public-media";
import { secondaryOriginalTitle } from "@iroha/shared/domain/media";
import { languageTagOf, toMediaRows } from "./media";

const mediaRow = (fields: Record<string, unknown>) =>
  toMediaRows([
    {
      id: "a",
      title: "A Title",
      format: "anime_season",
      status: "in_progress",
      progress_units: null,
      progress_total: null,
      ...fields,
    },
  ])[0];

describe("a row's counted progress", () => {
  it("states an in-progress count over its known total, with the bar to draw", () => {
    expect(
      mediaRow({ progress_units: 3, progress_total: 12 }).progress,
    ).toEqual({ label: "3/12 episodes", bar: { value: 3, max: 12 } });
  });
  it("states a count with no total in words and draws no bar", () => {
    expect(
      mediaRow({ format: "manga", progress_units: 5, progress_total: null })
        .progress,
    ).toEqual({ label: "5 volumes read", bar: null });
  });
  it("keeps a finished row's bare done/all count and draws no bar", () => {
    expect(
      mediaRow({ status: "completed", progress_units: 28, progress_total: 28 })
        .progress,
    ).toEqual({ label: "28/28", bar: null });
  });
  it("never invents 0/0 for a title with no counted unit", () => {
    expect(mediaRow({ format: "game" }).progress).toBeNull();
    expect(
      mediaRow({ progress_units: 0, progress_total: 0 }).progress,
    ).toBeNull();
    expect(mediaRow({ progress_units: 0 }).progress).toBeNull();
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
      progress: { label: "28/28", bar: null },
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

describe("the original title's language", () => {
  const entry = (fields: Record<string, unknown>) =>
    ({
      id: "a",
      title: "You and I Are Polar Opposites",
      format: "manga",
      status: "completed",
      progress_units: null,
      progress_total: null,
      ...fields,
    }) as Parameters<typeof toMediaRows>[0][number];

  it("carries the language the source recorded for the original title", () => {
    const [row] = toMediaRows([
      entry({ original_title: "相反的你和我", original_language: "zh-Hans" }),
    ]);
    expect(row.originalTitle).toBe("相反的你和我");
    expect(row.originalLanguage).toBe("zh-Hans");
  });

  it("omits the language rather than guessing it", () => {
    const [unknown] = toMediaRows([entry({ original_title: "相反的你和我" })]);
    const [malformed] = toMediaRows([
      entry({ original_title: "相反的你和我", original_language: "chinese" }),
    ]);
    // No original title means no title whose language could be declared.
    const [sameTitle] = toMediaRows([
      entry({
        original_title: "You and I Are Polar Opposites",
        original_language: "ja",
      }),
    ]);
    expect(unknown.originalLanguage).toBeNull();
    expect(malformed.originalLanguage).toBeNull();
    expect(sameTitle.originalTitle).toBeNull();
    expect(sameTitle.originalLanguage).toBeNull();
  });

  it("accepts a well-formed tag and rejects a label that is not one", () => {
    expect(languageTagOf("ja")).toBe("ja");
    expect(languageTagOf(" zh-Hant-TW ")).toBe("zh-Hant-TW");
    expect(languageTagOf("Japanese")).toBeNull();
    expect(languageTagOf("")).toBeNull();
    expect(languageTagOf(undefined)).toBeNull();
  });
});

describe("public covers", () => {
  it("maps the entry's cover path into the row the list renders", () => {
    const [withCover] = toMediaRows([
      {
        id: "a",
        title: "Frieren",
        format: "anime_season",
        status: "completed",
        progress_units: null,
        progress_total: null,
        cover_url: "/public/v1/media/media_a/cover?v=abc",
      },
    ]);
    const [withoutCover] = toMediaRows([
      {
        id: "b",
        title: "No Cover",
        format: "game",
        status: "completed",
        progress_units: null,
        progress_total: null,
      },
    ]);
    expect(withCover.coverUrl).toBe("/public/v1/media/media_a/cover?v=abc");
    expect(withoutCover.coverUrl).toBeNull();
  });

  it("gives a covered row an img with size, lazy loading and empty alt", () => {
    expect(publicCoverImage("/public/v1/media/media_a/cover?v=abc")).toEqual({
      src: "/public/v1/media/media_a/cover?v=abc",
      width: PUBLIC_COVER_WIDTH,
      height: PUBLIC_COVER_HEIGHT,
      loading: "lazy",
      decoding: "async",
      alt: "",
    });
  });

  it("gives a row without a cover nothing to render, so the placeholder shows", () => {
    expect(publicCoverImage(null)).toBeNull();
    expect(publicCoverImage("   ")).toBeNull();
  });
});

describe("secondaryOriginalTitle", () => {
  it("shows the work's original title only when it differs from the item title", () => {
    expect(
      secondaryOriginalTitle("The Apothecary Diaries", "薬屋のひとりごと"),
    ).toBe("薬屋のひとりごと");
    expect(secondaryOriginalTitle("Norwegian Wood", " Norwegian Wood ")).toBe(
      "",
    );
    expect(secondaryOriginalTitle("Norwegian Wood", undefined)).toBe("");
    expect(secondaryOriginalTitle("Norwegian Wood", "   ")).toBe("");
  });
});

describe("the date a row is filed under", () => {
  const row = (fields: Record<string, unknown>) =>
    toMediaRows([
      {
        id: "a",
        title: "A Title",
        format: "anime_season",
        status: "completed",
        progress_units: null,
        progress_total: null,
        ...fields,
      },
    ])[0];

  it("reads a month date as a month, never as its first day", () => {
    const dated = row({
      date: "2024-05-01",
      date_basis: "completed",
      date_precision: "month",
      finished_at: "2024-05-01T00:00:00Z",
    });
    expect(dated.dateText).toBe("May 2024");
    expect(dated.dateTime).toBe("2024-05");
    expect(dated.dateLabel).toBe("Finished");
    expect(dated.groupKey).toBe("2024-05");
    expect(dated.groupLabel).toBe("May 2024");
  });

  it("reads a year date as a year, with its own heading", () => {
    const dated = row({
      date: "2024-01-01",
      date_basis: "started",
      date_precision: "year",
    });
    expect(dated.dateText).toBe("2024");
    expect(dated.dateTime).toBe("2024");
    expect(dated.dateLabel).toBe("Started");
    expect(dated.groupKey).toBe("2024");
    expect(dated.groupLabel).toBe("2024");
  });

  it("labels a provider list-update as logged, not finished", () => {
    const dated = row({
      date: "2024-03-02",
      date_basis: "list_updated",
      date_precision: "day",
    });
    expect(dated.dateText).toBe("2024-03-02");
    expect(dated.dateTime).toBe("2024-03-02");
    expect(dated.dateLabel).toBe("Logged");
  });

  it("keeps a day date exactly as recorded, under its month heading", () => {
    const dated = row({
      date: "2024-03-02",
      date_basis: "completed",
      date_precision: "day",
    });
    expect(dated.dateText).toBe("2024-03-02");
    expect(dated.dateLabel).toBe("Finished");
    expect(dated.groupLabel).toBe("March 2024");
  });

  it("falls back to a day field only when the payload states no basis", () => {
    const legacy = row({ finished_at: "2024-03-04T00:00:00Z" });
    expect(legacy).toMatchObject({
      date: "2024-03-04",
      dateLabel: "Finished",
      datePrecision: "day",
    });
    // A coarse date the payload did not state is never inferred from these.
    const noBasis = row({
      finished_at: "2024-03-04T00:00:00Z",
      date: "2024-03-01",
    });
    expect(noBasis.dateText).toBe("2024-03-04");
  });

  it("puts an undated row in the date-unavailable group", () => {
    const undated = row({});
    expect(undated).toMatchObject({
      date: null,
      dateLabel: null,
      datePrecision: null,
      dateText: null,
      groupKey: "undated",
      groupLabel: "Date unavailable",
    });
  });
});
