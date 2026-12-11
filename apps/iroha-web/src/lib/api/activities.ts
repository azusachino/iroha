import type {
  Activity,
  ActivityOverview,
  ActivitySummary,
  Lap,
  ListActivitiesParams,
  RouteFeatureCollection,
  RoutePoint,
  SamplingPoint,
} from "@iroha/shared/domain/activity";
import type { DateBounds } from "@iroha/shared/format/scope";

import { getJSON, setTimezone, type Page, type RequestOptions } from "./http";

export function listActivities(
  params: ListActivitiesParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Page<Activity>> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  if (params.sport_type) query.set("sport_type", params.sport_type);
  if (!params.date && params.started_from)
    query.set("started_from", params.started_from);
  if (!params.date && params.started_to)
    query.set("started_to", params.started_to);
  if (params.min_distance_m != null)
    query.set("min_distance_m", String(params.min_distance_m));
  if (params.max_distance_m != null)
    query.set("max_distance_m", String(params.max_distance_m));
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.date) setTimezone(query);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Page<Activity>>(
    `/api/v1/activities${suffix}`,
    fetchFnOrOptions,
  );
}

// Walk the keyset pages for views that need a complete activity sweep (the
// server intentionally caps any single page at 100 rows).
export async function listAllActivities(
  params: ListActivitiesParams = {},
  maxItems = 500,
  fetchFn: typeof fetch = fetch,
): Promise<Activity[]> {
  if (maxItems <= 0) return [];

  const pageLimit = Math.min(Math.max(params.limit ?? 100, 1), 100);
  const activities: Activity[] = [];
  let cursor = params.cursor;

  while (activities.length < maxItems) {
    const page = await listActivities(
      { ...params, limit: pageLimit, cursor },
      fetchFn,
    );
    activities.push(...page.items);
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
  }

  return activities.slice(0, maxItems);
}

export function getActivity(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<Activity> {
  return getJSON<Activity>(
    `/api/v1/activities/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export function getActivityRoute(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<RoutePoint[]> {
  return getJSON<RoutePoint[]>(
    `/api/v1/activities/${encodeURIComponent(id)}/route`,
    fetchFn,
  );
}

export function getActivitySamplings(
  id: string,
  types?: string[],
  fetchFn: typeof fetch = fetch,
): Promise<SamplingPoint[]> {
  const suffix =
    types && types.length
      ? `?type=${types.map(encodeURIComponent).join(",")}`
      : "";
  return getJSON<SamplingPoint[]>(
    `/api/v1/activities/${encodeURIComponent(id)}/samplings${suffix}`,
    fetchFn,
  );
}

export function getActivityLaps(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<Lap[]> {
  return getJSON<Lap[]>(
    `/api/v1/activities/${encodeURIComponent(id)}/laps`,
    fetchFn,
  );
}

// --- Activity aggregates ---

export interface ActivitySummaryParams {
  // Scope every breakdown to one calendar year/month and/or one sport_type.
  // `date` is canonical; `year` remains a compatibility input for callers
  // that have not migrated yet. Omit both for all-time / all-sport totals.
  date?: string | null;
  year?: string | null;
  sport?: string | null;
  timezone?: string | null;
}

export function getActivitySummary(
  params: ActivitySummaryParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<ActivitySummary> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  else if (params.year) query.set("year", params.year);
  if (params.sport) query.set("sport", params.sport);
  if (params.timezone) query.set("timezone", params.timezone);
  else if (params.date || params.year) setTimezone(query);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<ActivitySummary>(
    `/api/v1/activities/summary${suffix}`,
    fetchFnOrOptions,
  );
}

export function getActivityBounds(
  fetchFn: typeof fetch = fetch,
): Promise<DateBounds> {
  const query = new URLSearchParams();
  setTimezone(query);
  return getJSON<DateBounds>(
    `/api/v1/activities/bounds?${query.toString()}`,
    fetchFn,
  );
}

export interface ActivityOverviewParams {
  recent?: number;
  timezone?: string | null;
}

export function getActivityOverview(
  params: ActivityOverviewParams = {},
  fetchFn: typeof fetch = fetch,
): Promise<ActivityOverview> {
  const query = new URLSearchParams();
  if (params.recent != null) query.set("recent", String(params.recent));
  setTimezone(query);
  if (params.timezone) query.set("timezone", params.timezone);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<ActivityOverview>(
    `/api/v1/activities/overview${suffix}`,
    fetchFn,
  );
}

export function getActivityRoutes(
  fetchFn: typeof fetch = fetch,
): Promise<RouteFeatureCollection> {
  return getJSON<RouteFeatureCollection>("/api/v1/activities/routes", fetchFn);
}
