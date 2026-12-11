import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import { currentYear } from "@iroha/shared/format/month";
import {
  parseCalendarScope,
  readCalendarScope,
  scopeFromParts,
  serializeCalendarScope,
  writeCalendarScope,
  type CalendarScope,
} from "@iroha/shared/format/scope";

import { IROHA_TIMEZONE } from "$lib/config";

// The Night screen keeps its period in the URL, so a period is shareable and
// browser Back returns to the night it was showing.
export function syncPeriodUrl(
  selectedYear: string,
  selectedMonth: string,
): void {
  const url = new URL(window.location.href);
  writeCalendarScope(
    url.searchParams,
    selectedMonth
      ? (parseCalendarScope(selectedMonth) ?? scopeFromParts(selectedYear))
      : scopeFromParts(selectedYear),
  );
  if (url.search !== window.location.search) replaceState(url, page.state);
}

export interface PeriodFromSearch {
  year: string;
  month: string;
}

// Reading the period back out of the URL after a Back/Forward: the same
// year/month pair the screen holds as state.
export function readPeriodFromSearch(
  searchParams: { get(name: string): string | null },
  fallback: CalendarScope,
): PeriodFromSearch {
  const scope = readCalendarScope(searchParams, {
    fallback,
    allowDay: false,
  });
  return {
    year:
      scope.kind === "year" || scope.kind === "month"
        ? String(scope.year)
        : scope.kind === "lifetime"
          ? ""
          : currentYear(new Date(), IROHA_TIMEZONE),
    month:
      scope.kind === "month" ? (serializeCalendarScope(scope) as string) : "",
  };
}
