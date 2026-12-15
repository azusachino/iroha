// Pure helpers for Almanac's Today composition: the masthead's dateline and
// volume line, ledger clock times, the ruled figures' goal and provenance
// wording, and the briefing lede. DB-free and unit-testable; every sentence
// states only what the day's own records carry — never an invented comparison.
import { DEFAULT_TIMEZONE } from "../../format/date";
import { formatDateShort, formatHumanDuration } from "../../format/format";
import type { ActivityRing } from "../../view-contracts/daily-view";
import { ringShape, type RingMode } from "../components/RingGauge";

const DASH = "—";

/** The masthead dateline for a canonical day: "Wednesday 9 December 2026".
 * Parsed at UTC so the calendar day never shifts with the reader's zone. */
export function dateline(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return day;
  }
}

/** The masthead's volume line, dated by the day's own year (D4 copy). */
export function volumeLine(day: string): string {
  const year = /^\d{4}/.exec(day)?.[0];
  return year ? `Vol. ${year} · Personal Edition` : "Personal Edition";
}

/** A wall-clock time in the owner's zone, for ledger and session entries. */
export function clockTime(iso: string, timezone = DEFAULT_TIMEZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return DASH;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    }).format(date);
  } catch {
    return DASH;
  }
}

/** The large serif figure: a whole number, grouped. */
export function figureNumber(value: number): string {
  return Number.isFinite(value)
    ? Math.round(value).toLocaleString("en-US")
    : DASH;
}

/** What sits beside the figure: the goal it was judged against, or the
 * trailing median when no goal was ever recorded. */
export function figureGoal(
  ring: ActivityRing,
  mode: RingMode,
): string | undefined {
  if (mode === "goal") {
    return `/ ${figureNumber(ring.goal)} ${ring.unit}`;
  }
  if (mode === "baseline") {
    return `vs ${figureNumber(ring.baseline ?? 0)} ${ring.unit} median`;
  }
  return undefined;
}

/** The muted provenance line under a figure. A carried goal names the day it
 * was recorded, so an inherited target never reads as this day's own. */
export function figureNote(
  ring: ActivityRing,
  mode: RingMode,
  pct: number,
): string {
  if (mode === "goal") {
    if (ring.goalAsOf) return `goal from ${formatDateShort(ring.goalAsOf)}`;
    return pct >= 100 ? "goal met" : `${pct}% of goal`;
  }
  if (mode === "baseline") {
    return "no goal recorded · 28-day median";
  }
  return "no goal recorded · no recent history";
}

export type BriefingLedeInput = {
  rings: ActivityRing[];
  mainNight?: { asleep_s: number; efficiency: number } | null;
  sessions: number;
  mediaRecords: number;
};

/** The briefing's lede: the day's own facts in the prototype's editorial
 * voice. Every clause derives from the passed records; a missing ring goal is
 * said, not glossed. Empty only when the day carries nothing at all. */
export function briefingLede(input: BriefingLedeInput): string {
  const sentences: string[] = [];
  const move = input.rings[0];
  if (move) {
    const shape = ringShape(move);
    if (shape.mode === "goal") {
      sentences.push(
        shape.closed
          ? "Move goal met."
          : `${figureNumber(move.value)} of ${figureNumber(move.goal)} kcal toward Move (${Math.round(shape.pct)}%).`,
      );
    } else if (shape.mode === "baseline") {
      sentences.push(
        `${figureNumber(move.value)} kcal against a ${figureNumber(move.baseline ?? 0)} kcal 28-day median for Move; no goal recorded.`,
      );
    } else {
      sentences.push("No goal recorded against Move.");
    }
  }
  if (input.mainNight) {
    sentences.push(
      `Slept ${formatHumanDuration(input.mainNight.asleep_s)} at ${Math.round(input.mainNight.efficiency * 100)}% efficiency.`,
    );
  }
  if (input.sessions === 1) {
    sentences.push("1 session logged.");
  } else {
    sentences.push(`${input.sessions} sessions logged.`);
  }
  if (input.mediaRecords === 1) {
    sentences.push("1 media record.");
  } else if (input.mediaRecords > 0) {
    sentences.push(`${input.mediaRecords} media records.`);
  }
  return sentences.join(" ");
}
