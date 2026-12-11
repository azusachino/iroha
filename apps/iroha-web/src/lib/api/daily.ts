import type {
  DailyAggregates,
  DailyDates,
  DailyRow,
  ListDailyParams,
} from "@iroha/shared/domain/daily";
import type { DateBounds } from "@iroha/shared/format/scope";

import { getJSON, setTimezone, type Page, type RequestOptions } from "./http";

// One day of the daily-activity + body-vitals module. The API keeps activity
// rings as one nullable object so the canonical wire shape is explicit: a
// missing ring is different from a ring whose values happen to be zero.
export function listDailyAggregates(
  granularity: "month" | "year",
  params: { date?: string; from?: string; to?: string } = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<DailyAggregates> {
  const query = new URLSearchParams({ granularity });
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  setTimezone(query);
  return getJSON<DailyAggregates>(
    `/api/v1/daily/aggregates?${query.toString()}`,
    fetchFnOrOptions,
  );
}

export function listDaily(
  params: ListDailyParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Page<DailyRow>> {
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
  return getJSON<Page<DailyRow>>(`/api/v1/daily${suffix}`, fetchFnOrOptions);
}

export function getDailyDates(
  fetchFn: typeof fetch = fetch,
): Promise<DailyDates> {
  const query = new URLSearchParams();
  setTimezone(query);
  return getJSON<DailyDates>(
    `/api/v1/daily/dates?${query.toString()}`,
    fetchFn,
  );
}

export function getDailyBounds(
  fetchFn: typeof fetch = fetch,
): Promise<DateBounds> {
  const query = new URLSearchParams();
  setTimezone(query);
  return getJSON<DateBounds>(
    `/api/v1/daily/bounds?${query.toString()}`,
    fetchFn,
  );
}

// Walk the keyset pages for history views. The daily endpoint caps any single
// request at 100 rows, so a larger historical window must follow cursors.
export async function listAllDaily(
  params: ListDailyParams = {},
  maxItems = 2000,
  fetchFn: typeof fetch = fetch,
): Promise<DailyRow[]> {
  if (maxItems <= 0) return [];

  const pageLimit = Math.min(Math.max(params.limit ?? 100, 1), 100);
  const rows: DailyRow[] = [];
  let cursor = params.cursor;

  while (rows.length < maxItems) {
    const page = await listDaily(
      { ...params, limit: pageLimit, cursor },
      fetchFn,
    );
    rows.push(...page.items);
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
  }

  return rows.slice(0, maxItems);
}
