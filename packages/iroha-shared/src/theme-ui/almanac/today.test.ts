import { describe, expect, it } from "vitest";
import type { ActivityRing } from "../../view-contracts/daily-view";
import {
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

  it("figureNote carries the goal, the median, or the missing history", () => {
    // The "goal from <date>" wording is gone (owner decision 2026-12-15,
    // with the ADR-0014 amendment): a goal reads as the goal, whatever day
    // it was recorded on. A closed ring says the goal is met by its own
    // shape (owner trim, 2026-12-16), so no label rides beside it.
    expect(figureNote("goal", 85)).toBe("85% of goal");
    expect(figureNote("goal", 100)).toBeUndefined();
    expect(figureNote("baseline", 85)).toBe("no goal recorded · 28-day median");
    expect(figureNote("none", 0)).toBe("no goal recorded · no recent history");
  });
});
