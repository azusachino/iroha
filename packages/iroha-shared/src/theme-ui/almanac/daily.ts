// Pure helpers for Almanac's Daily (Patterns) composition: the period axis
// labels, the ruled summary figures, the short-series note, and the ring
// legends' provenance lines. DB-free and unit-testable; every sentence
// states only what the scope's own records carry — never an invented
// comparison. Where the page says what Grapher's Daily says about the same
// evidence, the wording mirrors Grapher's, so a reader switching languages
// loses no fact; the ring lines restate the shared gauge's provenance
// wording (goal, carried date, 28-day median) because the gauge's template
// is not importable from a composition.
import { formatDateShort } from "../../format/format";
import type {
  ActivityRing,
  DailyPeriod,
} from "../../view-contracts/daily-view";
import type { RingShape } from "../components/RingGauge";
import type { StatFigureData } from "./StatRow.svelte";

const DASH = "—";

/** A grouped number for a figure, or the em dash when the source has no
 * value. */
export function figureValue(
  value: number | null | undefined,
  digits = 0,
): string {
  if (value == null || !Number.isFinite(value)) return DASH;
  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

/** The series chart's category label: the period label as the scope names
 * it, with a day-grain label shortened to "9/14" like Grapher's chart. */
export function axisLabel(
  label: string,
  gran: "day" | "month" | "year",
): string {
  if (gran !== "day") return label;
  const date = new Date(`${label}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
}

export interface DailySummary {
  /** The ruled figures, in reading order; empty when the row has nothing. */
  figures: StatFigureData[];
  /** The row's note when no figure can be stated at all. */
  empty?: string;
}

/** The summary row's figures: the latest period's steps, then the other
 * signals that period recorded — the same figures Grapher's focal band
 * states, as ruled serif numbers. */
export function summaryFigures(
  chrono: DailyPeriod[],
  gran: "day" | "month" | "year",
): DailySummary {
  const latest = chrono.at(-1);
  if (chrono.length === 0) {
    return {
      figures: [],
      empty: "No pattern periods recorded in this scope.",
    };
  }
  if (latest?.steps == null) {
    return { figures: [], empty: "Steps unavailable for the latest period." };
  }
  const figures: StatFigureData[] = [
    {
      key: "steps",
      label: gran === "day" ? "Latest day steps" : "Latest period steps",
      value: figureValue(latest.steps),
      sub: latest.label,
    },
  ];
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
  return { figures };
}

/** What the series chart says when the scope holds fewer periods than a
 * chart can carry: the same sentences Grapher's panel shows. */
export function shortSeriesSummary(chrono: DailyPeriod[]): string {
  if (chrono.length === 0) {
    return "No periods recorded in this scope.";
  }
  if (chrono.length === 1) {
    const only = chrono[0];
    const stepsText =
      only.steps == null ? "steps unavailable" : `${figureValue(only.steps)} steps`;
    return `Single period recorded: ${only.label} · ${stepsText}.`;
  }
  const [first, second] = chrono;
  const firstSteps =
    first.steps == null ? "steps unavailable" : `${figureValue(first.steps)} steps`;
  const secondSteps =
    second.steps == null
      ? "steps unavailable"
      : `${figureValue(second.steps)} steps`;
  return `Two periods recorded: ${first.label} (${firstSteps}) and ${second.label} (${secondSteps}).`;
}

export interface RingLegend {
  /** The ring's value, grouped. */
  value: string;
  /** What the value was judged against, in the gauge's own wording. */
  reference: string;
  /** Whether the goal ring closed. */
  met: boolean;
}

/** A ring legend's line: the value and the provenance the shared shaping
 * establishes — a goal (carried goals carry the day they were recorded), a
 * trailing median when no goal was ever recorded, or the plain absence. */
export function ringLegend(ring: ActivityRing, shape: RingShape): RingLegend {
  const value = figureValue(ring.value);
  if (shape.mode === "goal") {
    const suffix = ring.goalAsOf
      ? ` · goal from ${formatDateShort(ring.goalAsOf)}`
      : "";
    return {
      value,
      reference: `/${figureValue(ring.goal)} ${ring.unit}${suffix}`,
      met: shape.closed,
    };
  }
  if (shape.mode === "baseline") {
    return {
      value,
      reference: `${ring.unit} · no goal recorded · vs your 28-day median ${figureValue(ring.baseline ?? 0)} ${ring.unit}`,
      met: false,
    };
  }
  return {
    value,
    reference: `${ring.unit} · no goal recorded · no recent history`,
    met: false,
  };
}
