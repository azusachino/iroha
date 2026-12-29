// Shared Daily-view helpers: the grouped-number formatting, the period axis
// labels, the summary-figure derivation, the short-series sentences and the
// ring provenance wording that Grapher's Daily composition, the shared ring
// gauge and the Almanac Daily composition all state the same way, so a
// reader switching languages loses no fact. DB-free and unit-testable;
// every sentence states only what the scope's own records carry — never an
// invented comparison.
import { DISPLAY_LOCALE } from "../../format/locale";
import type {
  ActivityRing,
  DailyPeriod,
} from "../../view-contracts/daily-view";
import type { RingMode } from "./RingGauge";

const DASH = "—";

/** A grouped number for a figure, or the em dash when the source has no
 * value. */
export function figureValue(
  value: number | null | undefined,
  digits = 0,
): string {
  if (value == null || !Number.isFinite(value)) return DASH;
  return value.toLocaleString(DISPLAY_LOCALE, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

/** The series chart's category label: the period label as the scope names
 * it, with a day-grain label shortened to "9/14". */
export function axisLabel(
  label: string,
  gran: "day" | "month" | "year",
): string {
  if (gran !== "day") return label;
  const date = new Date(`${label}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
}

/** The latest period's steps figure label, by grain. Both compositions name
 * the band with it, so the words cannot drift apart. */
export function dailyStepsLabel(gran: "day" | "month" | "year"): string {
  return gran === "day" ? "Latest day steps" : "Latest period steps";
}

/** The rings block's note when the scanned recent days carry no ring data:
 * a missing latest reading is a missing setting, stated plainly instead of
 * letting the hero vanish. Both compositions render it, so the wording
 * lives here. */
export function ringsHeroEmptyNote(): string {
  return "No ring data recorded in the recent days scanned.";
}

export interface DailySummaryFigure {
  /** Identifies the figure ("steps", "distance", "move", "resting-hr",
   * "hrv") for keyed rendering and adapters. */
  key: string;
  label: string;
  value: string;
  /** The period the figure reads, when there is one. */
  sub?: string;
  /** The figure's unit word ("steps", "steps/d"), for adapters that show
   * one beside the value. */
  unit?: string;
}

export interface DailySummary {
  /** The figures, in reading order; empty when the row has nothing. */
  figures: DailySummaryFigure[];
  /** The row's note when the scope has no periods, or the latest period
   * recorded no steps (its other figures still render beside the note). */
  empty?: string;
}

/** The summary row's figures: the latest period's steps when it recorded
 * them, then the other signals that period recorded; with the steps
 * figure omitted and the empty note set when it recorded none. */
export function summaryFigures(
  chrono: DailyPeriod[],
  gran: "day" | "month" | "year",
): DailySummary {
  const latest = chrono.at(-1);
  if (!latest) {
    return {
      figures: [],
      empty: "No pattern periods recorded in this scope.",
    };
  }
  const figures: DailySummaryFigure[] = [];
  if (latest.steps != null) {
    figures.push({
      key: "steps",
      label: dailyStepsLabel(gran),
      value: figureValue(latest.steps),
      sub: latest.label,
      unit: gran === "day" ? "steps" : "steps/d",
    });
  }
  if (latest.distance != null) {
    figures.push({
      key: "distance",
      label: "Distance",
      value: `${figureValue(latest.distance, 1)} km`,
      sub: latest.label,
    });
  }
  if (latest.moveClosedPct != null) {
    figures.push({
      key: "move",
      label: "Move closure",
      value: `${Math.round(latest.moveClosedPct)}%`,
      sub: latest.label,
    });
  }
  if (latest.resting_hr != null) {
    figures.push({
      key: "resting-hr",
      label: "Resting HR",
      value: `${figureValue(latest.resting_hr, 1)} bpm`,
      sub: latest.label,
    });
  } else if (latest.hrv_sdnn != null) {
    figures.push({
      key: "hrv",
      label: "HRV (SDNN)",
      value: `${figureValue(latest.hrv_sdnn, 1)} ms`,
      sub: latest.label,
    });
  }
  return {
    figures,
    empty:
      latest.steps == null
        ? "Steps unavailable for the latest period."
        : undefined,
  };
}

/** What the series chart says when the scope holds fewer periods than a
 * chart can carry. */
export function shortSeriesSummary(chrono: DailyPeriod[]): string {
  if (chrono.length === 0) {
    return "No periods recorded in this scope.";
  }
  if (chrono.length === 1) {
    const only = chrono[0];
    const stepsText =
      only.steps == null
        ? "steps unavailable"
        : `${figureValue(only.steps)} steps`;
    return `Single period recorded: ${only.label} · ${stepsText}.`;
  }
  const [first, second] = chrono;
  const firstSteps =
    first.steps == null
      ? "steps unavailable"
      : `${figureValue(first.steps)} steps`;
  const secondSteps =
    second.steps == null
      ? "steps unavailable"
      : `${figureValue(second.steps)} steps`;
  return `Two periods recorded: ${first.label} (${firstSteps}) and ${second.label} (${secondSteps}).`;
}

/** How a ring's value was judged, in words: a goal, a trailing median when no
 * goal was ever recorded, or the plain absence. The carried-goal provenance
 * line ("goal from <date>") was removed by owner decision 2026-12-15, with
 * the ADR-0014 amendment. Never an error tone — a missing goal is a missing
 * setting, not a failed day. This is the shared ring gauge's own provenance
 * wording; compositions restate it through this function rather than
 * copying it. */
export function ringDetail(ring: ActivityRing, mode: RingMode): string {
  if (mode === "goal") {
    return `/${figureValue(ring.goal)} ${ring.unit}`;
  }
  if (mode === "baseline") {
    return `${ring.unit} · no goal recorded · vs your 28-day median ${figureValue(ring.baseline ?? 0)} ${ring.unit}`;
  }
  return `${ring.unit} · no goal recorded · no recent history`;
}
