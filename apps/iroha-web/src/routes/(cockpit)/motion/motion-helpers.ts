import {
  currentYear,
  MONTH_OPTIONS,
  monthBounds,
  monthOptionsInRange,
  yearOptionsInRange,
} from "@iroha/shared/format/month";
import {
  currentCalendarScope,
  readCalendarScope,
  scopeFromParts,
  serializeCalendarScope,
  writeCalendarScope,
  type CalendarScope,
  type DateBounds,
} from "@iroha/shared/format/scope";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import type { ActivityDisplaySummary, ListActivitiesParams } from "$lib/api";
import type {
  ActivitySummary,
  ActivitySummaryTotals,
} from "@iroha/shared/domain/activity";
import { IROHA_TIMEZONE } from "$lib/config";
import { sportLabel } from "$lib/sport";

// The Motion screen's pure readings: the records query a selection maps to,
// the chart window a period maps to, and the summary the header shows.
export function metricSport(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized.includes("hik")) return "hike";
  if (
    normalized.includes("ride") ||
    normalized.includes("cycl") ||
    normalized.includes("bik")
  )
    return "ride";
  if (normalized.includes("run")) return "run";
  if (normalized.includes("swim")) return "swim";
  if (normalized.includes("walk")) return "walk";
  return "other";
}

export function buildParamsFor(
  sportType: string,
  selectedYear: string,
  selectedMonth: string,
  pageSize: number,
): ListActivitiesParams {
  const params: ListActivitiesParams = { limit: pageSize };
  if (sportType) params.sport_type = sportType;
  const scope = scopeFromParts(selectedYear, selectedMonth);
  const date = serializeCalendarScope(scope);
  if (date) params.date = date;
  return params;
}

export function matchesScope(
  snapshot: { scope: ListActivitiesParams } | null,
  requested: ListActivitiesParams,
): boolean {
  return (
    !!snapshot &&
    snapshot.scope.date === requested.date &&
    snapshot.scope.sport_type === requested.sport_type
  );
}

export function scopeLabel(params: ListActivitiesParams): string {
  const period = params.date || "Lifetime";
  return params.sport_type
    ? `${period} · ${sportLabel(params.sport_type)}`
    : period;
}

export interface ChartWindow {
  from: string;
  to: string;
  grain: "day" | "month";
}

export function chartWindowFor(input: {
  selectedYear: string;
  selectedMonth: string;
  summaryMonths: string[];
  scopeMatches: boolean;
}): ChartWindow | null {
  const { selectedYear, selectedMonth, summaryMonths, scopeMatches } = input;
  if (selectedYear && selectedMonth) {
    const month = `${selectedYear}-${selectedMonth.padStart(2, "0")}`;
    const bounds = monthBounds(month);
    return { ...bounds, grain: "day" };
  }
  if (selectedYear) {
    return {
      from: `${selectedYear}-01-01`,
      to: `${Number(selectedYear) + 1}-01-01`,
      grain: "month",
    };
  }
  if (!scopeMatches) return null;
  const months = summaryMonths.toSorted();
  if (months.length === 0) return null;
  return {
    from: `${months[0]}-01`,
    to: monthBounds(months[months.length - 1]).to,
    grain: "month",
  };
}

// The real data range (fetched once, independent of the current selection) --
// not "today". A scoped summary request failing (e.g. a stale/tampered URL
// naming an out-of-range period) must never collapse these option lists, so
// they never read from the summary.
export function yearsFor(
  boundsReady: boolean,
  bounds: DateBounds,
  selectedYear: string,
): string[] {
  return boundsReady
    ? yearOptionsInRange(bounds)
    : selectedYear
      ? [selectedYear]
      : [];
}

export function monthsFor(
  boundsReady: boolean,
  selectedYear: string,
  bounds: DateBounds,
  selectedMonth: string,
): { value: string; label: string }[] {
  return boundsReady
    ? monthOptionsInRange(selectedYear, bounds)
    : MONTH_OPTIONS.filter((option) => option.value === selectedMonth);
}

export interface MotionScopeFromSearch {
  sport: string;
  year: string;
  month: string;
}

export function readMotionScope(searchParams: {
  get(name: string): string | null;
}): MotionScopeFromSearch {
  const defaultScope = currentCalendarScope("year", new Date(), IROHA_TIMEZONE);
  const requested = readCalendarScope(searchParams, {
    fallback: defaultScope,
    allowDay: false,
  });
  return {
    sport: searchParams.get("sport") ?? "",
    year:
      requested.kind === "year" || requested.kind === "month"
        ? String(requested.year)
        : requested.kind === "lifetime"
          ? ""
          : currentYear(new Date(), IROHA_TIMEZONE),
    month: requested.kind === "month" ? String(requested.month) : "",
  };
}

export function syncMotionUrl(
  sportType: string,
  selectedYear: string,
  selectedMonth: string,
): void {
  const url = new URL(window.location.href);
  if (sportType) url.searchParams.set("sport", sportType);
  else url.searchParams.delete("sport");
  writeCalendarScope(
    url.searchParams,
    scopeFromParts(selectedYear, selectedMonth),
  );
  if (url.search !== window.location.search) replaceState(url, page.state);
}

export function readMonthScope(searchParams: {
  get(name: string): string | null;
}): CalendarScope {
  return readCalendarScope(searchParams, {
    fallback: currentCalendarScope("year", new Date(), IROHA_TIMEZONE),
    allowDay: false,
  });
}

// The HTTP summary is year-wide even for a month date. Derive the bucket
// from the OBSERVED request, never the current (possibly pending) selection.
export function summaryTotalsFor(
  summary: ActivitySummary | null,
  scopeDate: string | undefined,
): ActivitySummaryTotals | null {
  if (!summary) return null;
  if (scopeDate && /^\d{4}-\d{2}$/.test(scopeDate)) {
    return (
      summary.by_month.find((bucket) => bucket.key === scopeDate) ?? {
        activity_count: 0,
        distance_m: 0,
        duration_s: 0,
        distance_known_count: 0,
        distance_unknown_count: 0,
        elevation_gain_m: 0,
      }
    );
  }
  return summary.totals;
}

export function displaySummaryFor(
  totals: ActivitySummaryTotals | null,
): ActivityDisplaySummary | null {
  if (!totals) return null;
  return {
    activity_count: totals.activity_count,
    distance_m:
      totals.distance_unknown_count > 0 && totals.distance_known_count === 0
        ? null
        : totals.distance_m,
    duration_s: totals.moving_time_s || totals.duration_s,
  };
}

// The Motion screen keeps its scope in the URL, so Back/Forward re-applies the
// scope the URL names.
export function onMotionPopState(
  apply: (scope: MotionScopeFromSearch) => void,
): () => void {
  const handler = () => apply(readMotionScope(page.url.searchParams));
  window.addEventListener("popstate", handler);
  return () => window.removeEventListener("popstate", handler);
}
