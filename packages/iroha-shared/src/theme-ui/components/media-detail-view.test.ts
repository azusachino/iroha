import { describe, expect, it } from "vitest";
import type { MediaChange, MediaDetail, MediaEvent } from "../../domain/media";
import {
  mediaDetailCount,
  mediaDetailCredits,
  mediaDetailDates,
  mediaDetailFacts,
  mediaHistory,
  mediaHistorySources,
  mediaPercentSeries,
  mediaRelatedTitles,
} from "./media-detail-view";

const event = (overrides: Partial<MediaEvent> = {}): MediaEvent => ({
  id: "e",
  event_type: "progressed",
  event_at: "2026-12-26T03:00:00Z",
  ...overrides,
});

const update = (overrides: Partial<MediaChange> = {}): MediaChange => ({
  id: "u",
  media_id: "m",
  title: "Synthetic manga",
  source_kind: "anilist",
  change_kind: "provider_activity",
  time_basis: "provider_activity",
  observed_at: "2026-12-28T00:00:00Z",
  effective_at: "2026-12-26T03:00:00Z",
  repeat_count: 0,
  ...overrides,
});

const detail = (overrides: Partial<MediaDetail> = {}): MediaDetail => ({
  item: {
    id: "m",
    title: "Synthetic manga",
    media_type: "manga",
    item_role: "standalone",
    status: "completed",
    last_update_at: "2026-12-26T03:00:00Z",
  },
  work: {
    id: "w",
    work_kind: "series",
    primary_title: "Synthetic manga",
    original_title: "",
    original_language: "ja",
    description: "",
  },
  creators: [],
  relations: [],
  events: [],
  updates: [],
  ...overrides,
});

describe("mediaHistory", () => {
  it("says once what an event and a provider update both record", () => {
    const chapters = { unit: "chapters", position: 65, total: 29 };
    expect(
      mediaHistory(
        detail({
          events: [
            event({ event_type: "completed" }),
            event({ ...chapters }),
          ],
          updates: [update({ ...chapters, status: "completed", rating: 8 })],
        }),
      ),
    ).toEqual([
      { date: "2026-12-26", summary: "Completed · Ch 65 · Rated 8/10" },
    ]);
  });

  it("reads several marks in a day as a range and keeps a usable total", () => {
    expect(
      mediaHistory(
        detail({
          events: [12, 3, 1].map((position) =>
            event({ unit: "episodes", position, total: 12 }),
          ),
        }),
      ),
    ).toEqual([{ date: "2026-12-26", summary: "Ep 1–12 / 12" }]);
  });

  it("dates both sides in the owner's day, newest first, undated last", () => {
    expect(
      mediaHistory(
        detail({
          events: [
            event({ event_at: "", event_type: "started" }),
            // 00:30 on the 27th in Tokyo.
            event({ event_at: "2026-12-26T15:30:00Z", progress_percent: 40 }),
          ],
          updates: [update({ effective_at: undefined, effective_on: "2026-12-30", status: "planned" })],
        }),
      ),
    ).toEqual([
      { date: "2026-12-30", summary: "Planned" },
      { date: "2026-12-27", summary: "40%" },
      { date: "Undated", summary: "Started" },
    ]);
  });

  it("still says something for a bare progress record", () => {
    expect(mediaHistory(detail({ events: [event()] }))[0].summary).toBe(
      "Progress recorded",
    );
    expect(mediaHistory(detail())).toEqual([]);
  });

  it("names its sources", () => {
    expect(
      mediaHistorySources(
        detail({ events: [event()], updates: [update(), update()] }),
      ),
    ).toBe("1 event · 2 provider updates");
  });
});

describe("media detail wording", () => {
  const progress = { status: "completed", unit: "chapters", play_count: 1 };

  it("drops a total smaller than what was read", () => {
    const count = (position?: number, total?: number) =>
      mediaDetailCount(detail({ progress: { ...progress, position, total } }));
    expect(count(65, 29)).toBe("65 chapters");
    expect(count(12, 29)).toBe("12 / 29 chapters");
    expect(count(12)).toBe("12 chapters");
    expect(count()).toBe("No progress recorded");
  });

  it("states type, status, publisher and dates", () => {
    const record = detail({
      progress: { ...progress, started_on: "2026-12-01", completed_on: "2026-12-26" },
    });
    record.item.publisher = "Synthetic Press";
    expect(mediaDetailFacts(record)).toBe("Manga · Completed · Synthetic Press");
    expect(mediaDetailDates(record)).toBe(
      "Started 2026-12-01 · Finished 2026-12-26",
    );
    expect(mediaDetailDates(detail())).toBe("");
  });

  it("joins one person's roles", () => {
    expect(
      mediaDetailCredits(
        detail({
          creators: [
            { id: "1", name: "Aki Example", role: "story" },
            { id: "1", name: "Aki Example", role: "art" },
            { id: "2", name: "Bo Example", role: "" },
          ],
        }),
      ),
    ).toEqual(["Aki Example (story, art)", "Bo Example"]);
  });

  it("orders the percent series oldest first", () => {
    expect(
      mediaPercentSeries(
        detail({
          events: [
            event({ event_at: "2026-12-26T03:00:00Z", progress_percent: 90 }),
            event({ event_at: "2026-12-20T03:00:00Z", progress_percent: 10 }),
            event({ position: 4 }),
          ],
        }),
      ).map((point) => point.percent),
    ).toEqual([10, 90]);
  });

  it("names a relation only from the side that recorded it", () => {
    const relation = {
      id: "r",
      relation_type: "SIDE_STORY",
      related_item_id: "media_2",
      related_title: "Synthetic spin-off",
      related_type: "anime_season",
    };
    expect(
      mediaRelatedTitles(
        detail({
          relations: [
            { ...relation, direction: "outgoing" },
            { ...relation, direction: "incoming" },
          ],
        }),
      ).map((title) => [title.href, title.detail]),
    ).toEqual([
      ["/library/media_2", "Side story · Anime"],
      ["/library/media_2", "Related · Anime"],
    ]);
  });
});
