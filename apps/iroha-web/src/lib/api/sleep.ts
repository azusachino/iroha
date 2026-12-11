import type {
  ListSleepParams,
  SleepAggregates,
  SleepOverview,
  SleepSegment,
  SleepSession,
} from "@iroha/shared/domain/sleep";
import type { DateBounds } from "@iroha/shared/format/scope";

import { getJSON, setTimezone, type Page, type RequestOptions } from "./http";

export function listSleep(
  params: ListSleepParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Page<SleepSession>> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.date || params.from || params.to) setTimezone(query);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Page<SleepSession>>(
    `/api/v1/sleep${suffix}`,
    fetchFnOrOptions,
  );
}

export function getSleep(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<SleepSession> {
  return getJSON<SleepSession>(
    `/api/v1/sleep/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export function getSleepSegments(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<SleepSegment[]> {
  return getJSON<SleepSegment[]>(
    `/api/v1/sleep/${encodeURIComponent(id)}/segments`,
    fetchFn,
  );
}

export function listSleepAggregates(
  granularity: "month" | "year" | "lifetime",
  params: { date?: string; from?: string; to?: string } = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<SleepAggregates> {
  const query = new URLSearchParams({ granularity });
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  setTimezone(query);
  return getJSON<SleepAggregates>(
    `/api/v1/sleep/aggregates?${query.toString()}`,
    fetchFnOrOptions,
  );
}

export function getSleepOverview(
  params: { recent?: number } = {},
  fetchFn: typeof fetch = fetch,
): Promise<SleepOverview> {
  const query = new URLSearchParams();
  if (params.recent != null) query.set("recent", String(params.recent));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<SleepOverview>(`/api/v1/sleep/overview${suffix}`, fetchFn);
}

export function getSleepBounds(
  fetchFn: typeof fetch = fetch,
): Promise<DateBounds> {
  const query = new URLSearchParams();
  setTimezone(query);
  return getJSON<DateBounds>(
    `/api/v1/sleep/bounds?${query.toString()}`,
    fetchFn,
  );
}
