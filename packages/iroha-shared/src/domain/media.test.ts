import { describe, expect, it } from "vitest";
import {
  mediaEventProgress,
  mediaEventVerb,
  mediaEventWording,
  type MediaHomeEvent,
} from "./media";

// The units the providers really send (apps/iroha-providers/anilist keeps
// "episodes", "chapters" and "volumes"; bangumi sends the same), each paired
// with the short form a Today row and an event log have room for.
const UNITS: [unit: string, prefix: string][] = [
  ["episodes", "Ep"],
  ["chapters", "Ch"],
  ["volumes", "Vol"],
];

function event(overrides: Partial<MediaHomeEvent>): MediaHomeEvent {
  return {
    id: "event-1",
    media_id: "media-1",
    title: "Synthetic title",
    event_type: "progressed",
    occurred_at: "2026-12-14T09:00:00Z",
    ...overrides,
  };
}

describe("mediaEventProgress", () => {
  it("names the unit and the count, with the total when there is one", () => {
    for (const [unit, prefix] of UNITS) {
      expect(mediaEventProgress({ unit, position: 5, total: 12 })).toBe(
        `${prefix} 5 / 12`,
      );
      expect(mediaEventProgress({ unit, position: 5 })).toBe(`${prefix} 5`);
    }
  });

  it("states a percent on its own when no count was recorded", () => {
    expect(mediaEventProgress({ progress_percent: 42 })).toBe("42%");
    expect(mediaEventProgress({ progress_percent: 42.6 })).toBe("43%");
  });

  it("prefers the count over the percent the same event also carries", () => {
    expect(
      mediaEventProgress({
        unit: "chapters",
        position: 120,
        progress_percent: 80,
      }),
    ).toBe("Ch 120");
  });

  it("says nothing when the event carries no amount at all", () => {
    expect(mediaEventProgress({})).toBeNull();
    expect(mediaEventProgress({ unit: "episodes" })).toBeNull();
    // A count with no unit it can name is not a number worth printing alone.
    expect(mediaEventProgress({ unit: "unknown", position: 5 })).toBeNull();
    expect(mediaEventProgress({ position: 5 })).toBeNull();
    // A zero total is not a total: a re-watch past its end still names the count.
    expect(
      mediaEventProgress({ unit: "episodes", position: 12, total: 0 }),
    ).toBe("Ep 12");
  });

  it("matches the unit whatever its case or padding", () => {
    expect(mediaEventProgress({ unit: " Episodes ", position: 3 })).toBe(
      "Ep 3",
    );
    expect(mediaEventProgress({ unit: "VOLUMES", position: 3 })).toBe("Vol 3");
  });
});

describe("mediaEventVerb", () => {
  it("says how far a progress event got instead of a bare verb", () => {
    expect(
      mediaEventVerb(event({ unit: "episodes", position: 5, total: 12 })),
    ).toBe("Ep 5 / 12");
    expect(mediaEventVerb(event({ progress_percent: 42 }))).toBe("42%");
  });

  it("keeps the fallback verb only when the event records no progress", () => {
    expect(mediaEventVerb(event({}))).toBe("Updated library");
    expect(mediaEventVerb(event({ unit: "episodes", position: 5 }))).toBe(
      "Ep 5",
    );
    expect(mediaEventVerb(event({ unit: "unknown", position: 5 }))).toBe(
      "Progressed",
    );
  });

  it("keeps a note, a rating and a finished event ahead of the count", () => {
    expect(mediaEventVerb(event({ note: "3h read" }))).toBe("3h read");
    expect(mediaEventVerb(event({ rating: 8 }))).toBe("Rated");
    expect(
      mediaEventVerb(
        event({ event_type: "completed", unit: "episodes", position: 12 }),
      ),
    ).toBe("Finished");
  });
});

describe("mediaEventWording", () => {
  it("says how far a progressed event got", () => {
    expect(mediaEventWording(event({ unit: "volumes", position: 3 }))).toBe(
      "Vol 3",
    );
    expect(mediaEventWording(event({ unit: "chapters", position: 120 }))).toBe(
      "Ch 120",
    );
    expect(mediaEventWording(event({ progress_percent: 42 }))).toBe("42%");
  });

  it("falls back to Progressed only when the event records no amount", () => {
    expect(mediaEventWording(event({}))).toBe("Progressed");
  });

  it("leaves every other event type saying its own type", () => {
    expect(mediaEventWording(event({ event_type: "started" }))).toBe("started");
    expect(
      mediaEventWording(
        event({ event_type: "completed", unit: "episodes", position: 12 }),
      ),
    ).toBe("completed");
  });
});
