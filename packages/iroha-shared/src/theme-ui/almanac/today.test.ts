import { describe, expect, it } from "vitest";
import type { ActivityRing } from "../../view-contracts/daily-view";
import {
  briefingLede,
  clockTime,
  dateline,
  figureGoal,
  figureNote,
  figureNumber,
  volumeLine,
} from "./today";

function ring(overrides: Partial<ActivityRing> = {}): ActivityRing {
  return {
    label: "Move",
    value: 512,
    goal: 600,
    unit: "kcal",
    color: "var(--ring-move)",
    source: "recorded",
    goalAsOf: null,
    baseline: null,
    ...overrides,
  };
}

describe("almanac today helpers", () => {
  it("dateline formats a canonical day at UTC", () => {
    expect(dateline("2026-12-09")).toBe("Wednesday, 9 December 2026");
  });

  it("dateline passes through a non-canonical string", () => {
    expect(dateline("not-a-day")).toBe("not-a-day");
  });

  it("volumeLine dates the volume by the day's own year", () => {
    expect(volumeLine("2026-12-09")).toBe("Vol. 2026 · Personal Edition");
    expect(volumeLine("junk")).toBe("Personal Edition");
  });

  it("clockTime renders a wall clock in the given zone and dashes junk", () => {
    expect(clockTime("2026-12-09T14:41:00Z", "Asia/Tokyo")).toBe("23:41");
    expect(clockTime("2026-12-09T14:41:00Z", "UTC")).toBe("14:41");
    expect(clockTime("nope")).toBe("—");
  });

  it("figureNumber groups whole numbers and dashes non-finite values", () => {
    expect(figureNumber(512)).toBe("512");
    expect(figureNumber(13509)).toBe("13,509");
    expect(figureNumber(Number.NaN)).toBe("—");
  });

  it("figureGoal states the goal, the median, or nothing", () => {
    expect(figureGoal(ring(), "goal")).toBe("/ 600 kcal");
    expect(figureGoal(ring({ baseline: 600 }), "baseline")).toBe(
      "vs 600 kcal median",
    );
    expect(figureGoal(ring({ goal: 0 }), "none")).toBeUndefined();
  });

  it("figureNote carries the goal's provenance", () => {
    expect(figureNote(ring({ goalAsOf: "2026-11-07" }), "goal", 85)).toBe(
      "goal from Nov 7",
    );
    expect(figureNote(ring(), "goal", 85)).toBe("85% of goal");
    expect(figureNote(ring(), "goal", 100)).toBe("goal met");
    expect(figureNote(ring(), "baseline", 85)).toBe(
      "no goal recorded · 28-day median",
    );
    expect(figureNote(ring({ goal: 0 }), "none", 0)).toBe(
      "no goal recorded · no recent history",
    );
  });

  it("briefingLede states the recorded facts and nothing invented", () => {
    expect(
      briefingLede({
        rings: [ring()],
        mainNight: { asleep_s: 26295, efficiency: 0.97 },
        sessions: 2,
        mediaRecords: 4,
      }),
    ).toBe(
      "512 of 600 kcal toward Move (85%). Slept 7 h 18 min at 97% efficiency. 2 sessions logged. 4 media records.",
    );
  });

  it("briefingLede says a met, median-judged or missing goal", () => {
    expect(
      briefingLede({ rings: [ring({ value: 620 })], sessions: 0 }),
    ).toContain("Move goal met.");
    expect(
      briefingLede({ rings: [ring({ goal: 0, baseline: 600 })], sessions: 0 }),
    ).toContain(
      "512 kcal against a 600 kcal 28-day median for Move; no goal recorded.",
    );
    expect(briefingLede({ rings: [ring({ goal: 0 })], sessions: 0 })).toContain(
      "No goal recorded against Move.",
    );
  });

  it("briefingLede singularises one record and omits empty media", () => {
    // No rings at all means no daily record: the lede says nothing about Move.
    expect(briefingLede({ rings: [], sessions: 1 })).toBe("1 session logged.");
    expect(briefingLede({ rings: [], sessions: 0 })).toBe("0 sessions logged.");
    expect(briefingLede({ rings: [], sessions: 0, mediaRecords: 1 })).toContain(
      "1 media record.",
    );
  });
});
