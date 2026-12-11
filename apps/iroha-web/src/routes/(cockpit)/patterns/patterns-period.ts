import { currentYear, yearOptionsInRange } from "@iroha/shared/format/month";
import {
  currentCalendarScope,
  readCalendarScope,
  serializeCalendarScope,
  type CalendarScope,
  type DateBounds,
} from "@iroha/shared/format/scope";

import { IROHA_TIMEZONE } from "$lib/config";
import type { Gran } from "./patterns-table";

// Which years and months the Patterns page may navigate, taken from the real
// data range rather than only the periods that happen to hold a chart bucket.
export function availableYearsFor(
  bounds: DateBounds,
  selectedYear: string,
): string[] {
  return yearOptionsInRange(bounds).length
    ? yearOptionsInRange(bounds)
    : [selectedYear || currentYear(new Date(), IROHA_TIMEZONE)];
}

export function availableMonthsFor(
  bounds: DateBounds,
  selectedYear: string,
): string[] {
  if (!bounds.min || !bounds.max) {
    const year = selectedYear || currentYear(new Date(), IROHA_TIMEZONE);
    return Array.from(
      { length: 12 },
      (_, index) => `${year}-${String(12 - index).padStart(2, "0")}`,
    );
  }
  const months: string[] = [];
  let year = Number(bounds.max.slice(0, 4));
  let month = Number(bounds.max.slice(5, 7));
  const minYear = Number(bounds.min.slice(0, 4));
  const minMonth = Number(bounds.min.slice(5, 7));
  while (year > minYear || (year === minYear && month >= minMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return months;
}

// The month the day view falls back to when nothing is selected: the newest
// month in scope, or the current month when history is empty.
export function activeMonthFor(
  scopedMonth: string,
  monthsInScope: string[],
  activeYear: string,
  bounds: DateBounds,
): string {
  return (
    scopedMonth ||
    (bounds.max
      ? monthsInScope[0]
      : `${activeYear}-${serializeCalendarScope(
          currentCalendarScope("month", new Date(), IROHA_TIMEZONE),
        )!.slice(5, 7)}`) ||
    ""
  );
}

export function periodLabelFor(
  gran: "day" | "month" | "year",
  scopedYear: string,
  scopedMonth: string,
  activeYear: string,
  activeMonth: string,
  formatMonth: (month: string) => string,
): string {
  return gran === "year"
    ? scopedYear || "Lifetime"
    : gran === "month"
      ? scopedMonth || `${activeYear} · all months`
      : activeMonth
        ? formatMonth(activeMonth)
        : "No month selected";
}

export function seriesRetryLabelFor(gran: "day" | "month" | "year"): string {
  return gran === "day"
    ? "Retry daily patterns"
    : gran === "year"
      ? "Retry yearly patterns"
      : "Retry monthly patterns";
}

export function granFromSearch(searchParams: {
  get(name: string): string | null;
}): Gran {
  const value = searchParams.get("gran");
  return value === "day" || value === "year" ? value : "month";
}

export interface PatternsScopeFromSearch {
  gran: Gran;
  year: string;
  month: string;
}

// Reading granularity and period back out of the URL, for the initial load
// and for Back/Forward.
export function readPatternsFromSearch(
  searchParams: { get(name: string): string | null },
  fallback: CalendarScope,
): PatternsScopeFromSearch {
  const requested = readCalendarScope(searchParams, {
    fallback,
    allowDay: false,
  });
  return {
    gran: granFromSearch(searchParams),
    year:
      requested.kind === "year" || requested.kind === "month"
        ? String(requested.year)
        : requested.kind === "lifetime"
          ? ""
          : currentYear(new Date(), IROHA_TIMEZONE),
    month:
      requested.kind === "month"
        ? (serializeCalendarScope(requested) as string)
        : "",
  };
}
