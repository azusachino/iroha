import type { DailyAggregateBucket, DailyRow } from "$lib/api";
import { DISPLAY_LOCALE } from "@iroha/shared/format/locale";
import type { SmallMultiple } from "@iroha/shared/theme-ui/components/DailySmallMultiples.svelte";
import {
  formatDateOnly,
  formatMonth as formatCanonicalMonth,
} from "$lib/format";

export type Gran = "day" | "month" | "year";

// A granularity-agnostic display row so the table + trends share one shape.
export interface Disp {
  label: string;
  // Raw, unformatted period ("2026-08-10" / "2026-08" / "2026") -- what
  // drillIntoPeriod acts on; label is display-only and not safe to parse.
  period: string;
  days: number | null;
  move: number | null;
  exercise: number | null;
  stand: number | null;
  moveClosedPct: number | null;
  steps: number | null;
  distance: number | null;
  resting_hr: number | null;
  hrv_sdnn: number | null;
  spo2_avg: number | null;
  respiratory_rate: number | null;
  vo2max: number | null;
  body_mass_kg: number | null;
}

export function fmtPeriod(iso: string, gran: Gran): string {
  if (gran === "year") return iso.slice(0, 4);
  return formatCanonicalMonth(iso.slice(0, 7));
}

export function dayToDisp(r: DailyRow): Disp {
  const ring = r.ring;
  // A ring's values are evidence even when no goal exists; only closure
  // needs a goal, and a baseline is not one. At day grain the figure is the
  // day's actual Move progress toward its goal -- a 95% day reads 95%, not
  // a binary 0/100 that drops off the trend chart. Rounded to a whole
  // percent like aggToDisp, so tooltips and chart data tables never print a
  // raw float. Month and year grains share the same column for the
  // backend's share of goal-bearing days closed (see aggToDisp).
  const hasRing = ring != null;
  const hasGoal = ring != null && ring.move_goal_kcal > 0;
  return {
    label: formatDateOnly(r.day),
    period: r.day.slice(0, 10),
    days: null,
    move: hasRing ? ring.move_kcal : null,
    exercise: hasRing ? ring.exercise_min : null,
    stand: hasRing ? ring.stand_hours : null,
    moveClosedPct: hasGoal
      ? Math.round((ring.move_kcal / ring.move_goal_kcal) * 100)
      : null,
    steps: r.steps ?? null,
    distance: r.distance_km ?? null,
    resting_hr: r.resting_hr ?? null,
    hrv_sdnn: r.hrv_sdnn ?? null,
    spo2_avg: r.spo2_avg ?? null,
    respiratory_rate: r.respiratory_rate ?? null,
    vo2max: r.vo2max ?? null,
    body_mass_kg: r.body_mass_kg ?? null,
  };
}

export function aggToDisp(b: DailyAggregateBucket, gran: Gran): Disp {
  const metricValue = (metric: string): number | null =>
    b.metrics.find((item) => item.metric === metric)?.value ?? null;
  // The averages pass through as the backend reports them: null is missing
  // ring data, a 0 is an observed zero -- neither is rewritten into the
  // other. Closure comes from the backend's goal-bearing denominator, so it
  // never gates on whether the period happened to record a move average.
  return {
    label: fmtPeriod(b.period, gran),
    period: gran === "year" ? b.period.slice(0, 4) : b.period.slice(0, 7),
    days: b.days,
    move: b.move_kcal_avg,
    exercise: b.exercise_min_avg,
    stand: b.stand_hours_avg,
    moveClosedPct:
      b.move_closed_pct == null ? null : Math.round(b.move_closed_pct),
    steps: metricValue("steps"),
    distance: metricValue("distance_km"),
    resting_hr: metricValue("resting_hr"),
    hrv_sdnn: metricValue("hrv_sdnn"),
    spo2_avg: metricValue("spo2_avg"),
    respiratory_rate: metricValue("respiratory_rate"),
    vo2max: metricValue("vo2max"),
    body_mass_kg: metricValue("body_mass_kg"),
  };
}

export interface ChronoInput {
  gran: Gran;
  dayRows: DailyRow[];
  daysMonth: string;
  monthly: DailyAggregateBucket[];
  monthlyYear: string;
  activeYear: string;
  scopedMonth: string;
  yearly: DailyAggregateBucket[];
  yearlyYear: string;
}

// Chronological (oldest→newest) for sparklines; table is its reverse.
export function chronoRows(input: ChronoInput): Disp[] {
  if (input.gran === "day") {
    return [...input.dayRows]
      .filter((row) => row.day.startsWith(input.daysMonth))
      .reverse()
      .map(dayToDisp);
  }
  if (input.gran === "month") {
    return input.monthly
      .filter(
        (bucket) =>
          bucket.period.startsWith(input.monthlyYear || input.activeYear) &&
          (!(
            input.scopedMonth &&
            input.scopedMonth.startsWith(input.monthlyYear || input.activeYear)
          ) ||
            bucket.period.startsWith(input.scopedMonth)),
      )
      .map((bucket) => aggToDisp(bucket, input.gran));
  }
  return input.yearly
    .filter(
      (bucket) =>
        !input.yearlyYear || bucket.period.startsWith(input.yearlyYear),
    )
    .map((bucket) => aggToDisp(bucket, input.gran));
}

export function trendChartsFor(chrono: Disp[]): SmallMultiple[] {
  const ser = (pick: (d: Disp) => number | null): (number | null)[] =>
    chrono.map((d) => pick(d));
  return [
    {
      label: "Steps",
      values: ser((d) => d.steps),
      color: "var(--accent)",
      unit: "steps",
    },
    {
      label: "Resting HR",
      values: ser((d) => d.resting_hr),
      color: "var(--sport-run)",
      unit: "bpm",
    },
    {
      label: "HRV",
      values: ser((d) => d.hrv_sdnn),
      color: "var(--sport-cycling)",
      unit: "ms",
    },
    {
      label: "Move ring closed",
      values: ser((d) => d.moveClosedPct),
      color: "var(--ring-move)",
      unit: "%",
    },
  ];
}

export function formatNumber(v: number | null | undefined, digits: number) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  return v.toLocaleString(DISPLAY_LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
