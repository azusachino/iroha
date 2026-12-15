import { describe, expect, it } from "vitest";
import { todayFigureNotes } from "./today-notes";

describe("today figure notes", () => {
  it("a fully recorded day carries no notes", () => {
    expect(
      todayFigureNotes({ hasRing: true, hasSteps: true, dailyUnavailable: false }),
    ).toEqual([]);
  });

  it("a missing daily row is said, never a blank", () => {
    expect(
      todayFigureNotes({ hasRing: false, hasSteps: false, dailyUnavailable: false }),
    ).toEqual([
      "No activity rings recorded for this day.",
      "No steps recorded for this day.",
    ]);
  });

  it("an unavailable daily section says so for rings and steps", () => {
    expect(
      todayFigureNotes({ hasRing: false, hasSteps: false, dailyUnavailable: true }),
    ).toEqual([
      "Activity rings unavailable for this day.",
      "Steps unavailable for this day.",
    ]);
  });

  it("a day with rings but no steps notes only the steps", () => {
    expect(
      todayFigureNotes({ hasRing: true, hasSteps: false, dailyUnavailable: false }),
    ).toEqual(["No steps recorded for this day."]);
  });
});
