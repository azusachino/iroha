import type { Meta, RouteFeatureCollection } from "$lib/public/types";
import type { Activity } from "$lib/public/types";
import {
  cityGroupsForRoutes,
  filterByYearAndSport,
  monthlyBuckets,
} from "$lib/public/aggregate";
import {
  MONTH_LABELS,
  buildPublicSportBuckets,
  sortPublicActivities,
  summarizePublicActivities,
  type PublicSortEntry,
  type PublicSortKey,
} from "$lib/public/showcase-helpers";
import { formatDistance, formatSport } from "$lib/format";
import { canonicalSport } from "@iroha/shared/domain/sport";

// The archive's readings, derived from one year of activities. Pure: no
// resources, no URL, no state, so the state module only wires them up and the
// panels only render them.
export function selectedYearTotalsFor(
  activities: Activity[],
  selectedYear: string,
  sportFilter: string | null,
) {
  return summarizePublicActivities(
    filterByYearAndSport(activities, selectedYear, sportFilter),
  );
}

export type SelectedYearTotals = ReturnType<typeof selectedYearTotalsFor>;

export function distanceSubFor(totals: SelectedYearTotals): string | undefined {
  const { distance_known_count, distance_unknown_count } = totals;
  if (distance_unknown_count === 0) return undefined;
  if (distance_known_count === 0)
    return `Distance unavailable for ${distance_unknown_count} ${distance_unknown_count === 1 ? "activity" : "activities"}`;
  return `Known distance for ${distance_known_count} of ${totals.activity_count} activities; ${distance_unknown_count} unavailable`;
}

export function summaryContextFor(
  selectedYear: string,
  sportFilter: string | null,
): string {
  return `${selectedYear || "No records"} · ${sportFilter ? formatSport(sportFilter) : "All sports"}`;
}

export function distanceValueFor(totals: SelectedYearTotals): string {
  return totals.distance_unknown_count > 0 && totals.distance_known_count === 0
    ? "—"
    : formatDistance(totals.distance_m);
}

// The year's runs alone, whatever the sport filter: a distance summed across
// walks, rides and runs is not a figure this archive claims.
export function selectedYearRunningTotalsFor(
  activities: Activity[],
  selectedYear: string,
): SelectedYearTotals {
  return summarizePublicActivities(
    filterByYearAndSport(activities, selectedYear, null).filter(
      (activity) => canonicalSport(activity.sport_type) === "run",
    ),
  );
}

export function monthlyAllFor(
  activities: Activity[],
  sportFilter: string | null,
) {
  return monthlyBuckets(filterByYearAndSport(activities, null, sportFilter));
}

export interface MonthSlot {
  label: string;
  key: string;
  bucket: ReturnType<typeof monthlyBuckets>[number] | undefined;
}

export function monthSlotsFor(
  selectedYear: string,
  monthlyAll: ReturnType<typeof monthlyBuckets>,
): MonthSlot[] {
  if (!selectedYear) return [];
  const byKey = new Map(monthlyAll.map((b) => [b.key, b]));
  return MONTH_LABELS.map((label, idx) => {
    const key = `${selectedYear}-${String(idx + 1).padStart(2, "0")}`;
    return { label, key, bucket: byKey.get(key) };
  });
}

// A month column shows distance only when distance is actually the better
// read: any month with unknown distance, and no month with known distance,
// means the count is the honest metric.
export function monthMetricFor(
  monthSlots: MonthSlot[],
): "activity_count" | "distance_m" {
  return monthSlots.some(
    (slot) => (slot.bucket?.distance_unknown_count ?? 0) > 0,
  ) || !monthSlots.some((slot) => (slot.bucket?.distance_known_count ?? 0) > 0)
    ? "activity_count"
    : "distance_m";
}

export function sportBucketsFor(activities: Activity[], selectedYear: string) {
  return buildPublicSportBuckets(
    filterByYearAndSport(activities, selectedYear, null),
  );
}

export function sportMaxFor(
  sportBuckets: ReturnType<typeof buildPublicSportBuckets>,
): number {
  return Math.max(1, ...sportBuckets.map((s) => s.activity_count));
}

export interface RouteReadings {
  selectedYearRoutes: NonNullable<RouteFeatureCollection["features"]>;
  filteredRoutes: NonNullable<RouteFeatureCollection["features"]>;
  cityGroups: ReturnType<typeof cityGroupsForRoutes>;
  maxRunCount: number;
  hasPendingLocations: boolean;
  mappedRoutes: NonNullable<RouteFeatureCollection["features"]>;
}

export function routeReadingsFor(
  routes: RouteFeatureCollection,
  selectedYear: string,
  sportFilter: string | null,
  cityFilter: string | null,
): RouteReadings {
  const selectedYearRoutes =
    selectedYear && routes?.features
      ? routes.features.filter((f) => f.properties.year === selectedYear)
      : (routes?.features ?? []);
  const filteredRoutes = sportFilter
    ? selectedYearRoutes.filter((f) => f.properties.sport_type === sportFilter)
    : selectedYearRoutes;
  const cityGroups = cityGroupsForRoutes(filteredRoutes);
  const maxRunCount = Math.max(1, ...cityGroups.map((g) => g.runCount));
  const hasPendingLocations = cityGroups.some((g) => g.status === "pending");
  const mappedRoutes = cityFilter
    ? filteredRoutes.filter(
        (f) => (f.properties.city || "Unknown") === cityFilter,
      )
    : filteredRoutes;
  return {
    selectedYearRoutes,
    filteredRoutes,
    cityGroups,
    maxRunCount,
    hasPendingLocations,
    mappedRoutes,
  };
}

// Preserve the former TanStack v8 toggle defaults, including Shift state.
// The existing row ordering deliberately uses only the leading key.
export function nextSorting(
  sorting: PublicSortEntry[],
  id: PublicSortKey,
  shiftKey: boolean,
  firstRow: Activity | undefined,
): PublicSortEntry[] {
  const current = sorting.find((sort) => sort.id === id);
  const firstDesc = typeof firstRow?.[id] !== "string";
  const remove = current && current.desc !== firstDesc;
  const next = {
    id,
    desc: remove ? false : current ? !current.desc : firstDesc,
  };
  if (shiftKey && sorting.length) {
    return remove
      ? sorting.filter((sort) => sort.id !== id)
      : current
        ? sorting.map((sort) => (sort.id === id ? next : sort))
        : [...sorting, next];
  }
  return remove && sorting.at(-1)?.id === id ? [] : [next];
}

export function sortedActivitiesFor(
  activities: Activity[],
  selectedYear: string,
  sportFilter: string | null,
  sorting: PublicSortEntry[],
) {
  return sortPublicActivities(
    filterByYearAndSport(activities, selectedYear, sportFilter),
    sorting,
  );
}

export function scopeOptionsFor(
  years: string[],
): { value: string; label: string }[] {
  return years.map((year) => ({ value: year, label: String(year) }));
}

// The index's totals for the selected year, for the panels that read counts
// without fetching that year's part.
export function undatedCountFor(meta: Meta, family: string): number {
  const counts = meta.undated as Record<string, number> | undefined;
  const count = counts?.[family];
  return typeof count === "number" && count > 0 ? count : 0;
}

// The index's public record count for one media family in the selected year,
// known before that year's part is fetched.
export function mediaYearCountFor(
  meta: Meta,
  scope: string,
  family: string,
): number {
  const entry = meta.years?.find((year) => String(year.year) === scope);
  const count = (entry as Record<string, unknown> | undefined)?.[family];
  return typeof count === "number" ? count : 0;
}

// A year with no record in a family would leave its panel empty above a
// closed group, so the group starts open in exactly that case.
export function undatedStartsOpenFor(
  meta: Meta,
  scope: string,
  family: string,
): boolean {
  return (
    undatedCountFor(meta, family) > 0 &&
    mediaYearCountFor(meta, scope, family) === 0
  );
}
