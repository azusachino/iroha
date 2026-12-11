import type { DateBounds } from "@iroha/shared/format/scope";
import { yearOptionsInRange } from "@iroha/shared/format/month";

import type { SleepAggregateBucket, SleepSession } from "$lib/api";
import { formatDateOnly, formatMonth } from "$lib/format";

// The Night screen reads one night at a time but charts a year, a month or
// all history. These are the pure readings of those aggregate buckets: no
// resources, no URL, no state, so the route's state file only wires them up.
export interface PeriodOption {
  value: string;
  label: string;
}

export function emptyBucket(period: string): SleepAggregateBucket {
  return {
    period,
    session_count: 0,
    main_sleep_count: 0,
    nap_count: 0,
    observed_wake_dates: 0,
    average_asleep_s: 0,
    average_time_in_bed_s: 0,
    average_efficiency: 0,
    core_s: 0,
    deep_s: 0,
    rem_s: 0,
    awake_s: 0,
    unspecified_s: 0,
  };
}

export function formatPeriod(
  period: string,
  granularity: "month" | "year",
): string {
  if (granularity === "year") return period.slice(0, 4);
  return formatMonth(period.slice(0, 7));
}

export function periodYearOptions(
  bounds: DateBounds,
  selectedYear: string,
): string[] {
  if (bounds.min) return yearOptionsInRange(bounds);
  return selectedYear ? [selectedYear] : [];
}

// Full "YYYY-MM" period values (this page's own month convention), not
// month.ts's bare 1-12 -- built directly from bounds rather than reusing
// monthOptionsInRange, which returns the other convention. Newest first,
// matching yearOptionsInRange's and monthOptionsInRange's own convention.
export function periodMonthOptions(
  selectedYear: string,
  selectedMonth: string,
  bounds: DateBounds,
): PeriodOption[] {
  if (!selectedYear) return [];
  if (!bounds.min || !bounds.max)
    return selectedMonth
      ? [
          {
            value: selectedMonth,
            label: formatPeriod(selectedMonth, "month"),
          },
        ]
      : [];
  const minYear = bounds.min.slice(0, 4);
  const maxYear = bounds.max.slice(0, 4);
  if (selectedYear < minYear || selectedYear > maxYear) return [];
  const start = selectedYear === minYear ? Number(bounds.min.slice(5, 7)) : 1;
  const end = selectedYear === maxYear ? Number(bounds.max.slice(5, 7)) : 12;
  const options: PeriodOption[] = [];
  for (let month = end; month >= start; month--) {
    const period = `${selectedYear}-${String(month).padStart(2, "0")}`;
    options.push({
      value: period,
      label: formatPeriod(`${period}-01T00:00:00Z`, "month"),
    });
  }
  return options;
}

export function visibleYearBuckets(
  yearlyBuckets: SleepAggregateBucket[],
  selectedYear: string,
): SleepAggregateBucket[] {
  return selectedYear === ""
    ? yearlyBuckets
    : yearlyBuckets.filter(
        (bucket) => bucket.period.slice(0, 4) === selectedYear,
      );
}

export function visibleMonthBuckets(
  monthlyBuckets: SleepAggregateBucket[],
  selectedYear: string,
  selectedMonth: string,
): SleepAggregateBucket[] {
  return monthlyBuckets.filter((bucket) => {
    const period = bucket.period.slice(0, 7);
    return (
      (selectedYear === "" || period.slice(0, 4) === selectedYear) &&
      (selectedMonth === "" || period === selectedMonth)
    );
  });
}

export function focusedBucketFor(
  monthBuckets: SleepAggregateBucket[],
  yearBuckets: SleepAggregateBucket[],
  selectedMonth: string,
  selectedYear: string,
): SleepAggregateBucket | null {
  return selectedMonth !== ""
    ? (monthBuckets.find(
        (bucket) => bucket.period.slice(0, 7) === selectedMonth,
      ) ?? null)
    : selectedYear !== ""
      ? (yearBuckets.find(
          (bucket) => bucket.period.slice(0, 4) === selectedYear,
        ) ?? null)
      : null;
}

// These reads cover ALL history, so a successful inventory can project a
// new selected period immediately. Missing buckets are zero only on success.
export function sleepSummaryFor(
  buckets: {
    monthBuckets: SleepAggregateBucket[];
    yearBuckets: SleepAggregateBucket[];
    lifetimeBucket: SleepAggregateBucket | null;
  },
  selectedMonth: string,
  selectedYear: string,
  hasAggregates: boolean,
): SleepAggregateBucket | null {
  if (!hasAggregates) return null;
  const bucket = selectedMonth
    ? buckets.monthBuckets.find((bucket) => bucket.period === selectedMonth)
    : selectedYear
      ? buckets.yearBuckets.find((bucket) => bucket.period === selectedYear)
      : buckets.lifetimeBucket;
  return bucket ?? emptyBucket(selectedMonth || selectedYear || "lifetime");
}

export interface AvailableSummary {
  scope: string;
  summary: SleepAggregateBucket;
}

export function availableSummaryFor(
  sleepSummary: SleepAggregateBucket | null,
  inventory: {
    selectedYear: string;
    hasYearInventory: boolean;
    yearBuckets: SleepAggregateBucket[];
    hasLifetimeInventory: boolean;
    lifetimeBucket: SleepAggregateBucket | null;
  },
): AvailableSummary | null {
  if (sleepSummary) return null;
  if (inventory.selectedYear && inventory.hasYearInventory) {
    const year =
      inventory.yearBuckets.find(
        (bucket) => bucket.period === inventory.selectedYear,
      ) ?? emptyBucket(inventory.selectedYear);
    return { scope: inventory.selectedYear, summary: year };
  }
  if (inventory.hasLifetimeInventory)
    return {
      scope: "Lifetime",
      summary: inventory.lifetimeBucket ?? emptyBucket("lifetime"),
    };
  return null;
}

export function rollupBucketsFor(
  monthBuckets: SleepAggregateBucket[],
  yearBuckets: SleepAggregateBucket[],
  selectedMonth: string,
  selectedYear: string,
): SleepAggregateBucket[] {
  if (selectedMonth !== "") return [];
  if (selectedYear !== "") {
    return monthBuckets.filter(
      (bucket) => bucket.period.slice(0, 4) === selectedYear,
    );
  }
  return yearBuckets;
}

export function nightsHeadingFor(selectedMonth: string): string {
  return selectedMonth !== ""
    ? "Sessions in selected month"
    : "Recent session detail";
}

export interface StageSlice {
  name: string;
  value: number;
  color: string;
}

export function architectureStagesFor(
  selected: SleepSession | null,
): StageSlice[] {
  return [
    { name: "Core", value: selected?.core_s ?? 0, color: "var(--accent)" },
    { name: "Deep", value: selected?.deep_s ?? 0, color: "var(--accent-2)" },
    { name: "REM", value: selected?.rem_s ?? 0, color: "var(--ring-move)" },
    {
      name: "Awake",
      value: selected?.awake_s ?? 0,
      color: "var(--ring-exercise)",
    },
    ...(selected?.unspecified_s
      ? [
          {
            name: "Unspecified",
            value: selected.unspecified_s,
            color: "var(--text-muted)",
          },
        ]
      : []),
  ];
}

export function activeStageSecondsFor(
  activeStage: string,
  selected: SleepSession | null,
): number {
  return activeStage === "Core"
    ? (selected?.core_s ?? 0)
    : activeStage === "Deep"
      ? (selected?.deep_s ?? 0)
      : activeStage === "REM"
        ? (selected?.rem_s ?? 0)
        : activeStage === "Awake"
          ? (selected?.awake_s ?? 0)
          : (selected?.unspecified_s ?? 0);
}

export function averageAsleepFor(
  sleepSummary: SleepAggregateBucket | null,
): number | null {
  return sleepSummary && sleepSummary.main_sleep_count > 0
    ? sleepSummary.average_asleep_s
    : null;
}

export function averageEfficiencyFor(
  sleepSummary: SleepAggregateBucket | null,
): number | null {
  return sleepSummary && sleepSummary.main_sleep_count > 0
    ? sleepSummary.average_efficiency
    : null;
}

export function heroEyebrowFor(period: {
  isPeriodFiltered: boolean;
  wakeDate: string | null;
  selectedMonth: string;
  selectedYear: string;
}): string {
  if (!period.isPeriodFiltered) {
    return `Last night · ${period.wakeDate ? formatDateOnly(period.wakeDate) : ""}`;
  }
  const periodLabel = period.selectedMonth
    ? formatPeriod(`${period.selectedMonth}-01T00:00:00Z`, "month")
    : period.selectedYear;
  return `Selected night · ${periodLabel}`;
}

export function monthMaxAsleepFor(
  monthBuckets: SleepAggregateBucket[],
): number {
  return Math.max(1, ...monthBuckets.map((bucket) => bucket.average_asleep_s));
}

export function yearMaxSessionsFor(
  yearBuckets: SleepAggregateBucket[],
): number {
  return Math.max(1, ...yearBuckets.map((bucket) => bucket.session_count));
}
