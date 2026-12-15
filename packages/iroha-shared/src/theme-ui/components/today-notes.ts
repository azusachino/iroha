// Shared Today empty-state notes for the daily figures: what the day's
// daily record is missing, worded once so Grapher's focal band and Almanac's
// figures column cannot drift. DB-free and unit-testable.
export function todayFigureNotes(input: {
  hasRing: boolean;
  hasSteps: boolean;
  dailyUnavailable: boolean;
}): string[] {
  const notes: string[] = [];
  if (!input.hasRing) {
    notes.push(
      input.dailyUnavailable
        ? "Activity rings unavailable for this day."
        : "No activity rings recorded for this day.",
    );
  }
  if (!input.hasSteps) {
    notes.push(
      input.dailyUnavailable
        ? "Steps unavailable for this day."
        : "No steps recorded for this day.",
    );
  }
  return notes;
}
