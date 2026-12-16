// Pure helpers for Almanac's Today composition: the masthead's dateline and
// volume line, ledger clock times, and the rings' goal and provenance
// wording. DB-free and unit-testable; every sentence states only what the
// day's own records carry — never an invented comparison.
import { DEFAULT_TIMEZONE } from "../../format/date";
import type { ActivityRing } from "../../view-contracts/daily-view";
import type { RingMode } from "../components/RingGauge";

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

/** The muted provenance line under a ring figure, or undefined for a
 * closed goal ring: the closed arc carries the fact itself, so no
 * separate label rides beside it (owner trim, 2026-12-16). The "goal
 * from <date>" wording was removed by owner decision (2026-12-15, with
 * the ADR-0014 amendment): a goal reads as the goal, a median as the
 * habit reference it is. */
export function figureNote(mode: RingMode, pct: number): string | undefined {
  if (mode === "baseline") {
    return "no goal recorded · 28-day median";
  }
  if (mode === "none") {
    return "no goal recorded · no recent history";
  }
  return pct >= 100 ? undefined : `${pct}% of goal`;
}
