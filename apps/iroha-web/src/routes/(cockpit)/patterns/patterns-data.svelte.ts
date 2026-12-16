import {
  getDailyBounds,
  listDaily,
  listDailyAggregates,
  type DailyAggregateBucket,
  type DailyRow,
} from "$lib/api";
import { parseCalendarScope, scopeBounds } from "@iroha/shared/format/scope";
import type { DateBounds } from "@iroha/shared/format/scope";
import { createAsyncResource } from "$lib/asyncResource.svelte";

// The Patterns page's four datasets and the guards that keep a redundant
// refetch from blanking a chart that is already showing the same period.
export interface PatternsDataOptions {
  gran: () => "day" | "month" | "year";
  selectedYear: () => string;
  selectedMonth: () => string;
  activeMonth: () => string;
  setRange: (from: string | undefined, to: string | undefined) => void;
}

export function createPatternsData(options: PatternsDataOptions) {
  // The rings hero's walk back for the latest ring-bearing day: pages of 30
  // days, at most 3 (~3 months), so a watch-less stretch cannot paginate the
  // whole history on every load.
  const LATEST_RING_SCAN_LIMIT = 30;
  const LATEST_RING_SCAN_MAX_PAGES = 3;
  const monthlyResource = createAsyncResource<{
    year: string;
    buckets: DailyAggregateBucket[];
  }>();
  const yearlyResource = createAsyncResource<{
    year: string;
    buckets: DailyAggregateBucket[];
  }>();
  const daysResource = createAsyncResource<{
    month: string;
    rows: DailyRow[];
  }>();
  const boundsResource = createAsyncResource<DateBounds>();
  const latestDayResource = createAsyncResource<DailyRow | null>();

  async function loadMonthly(forceRefresh = false) {
    const year = options.selectedYear();
    if (
      !forceRefresh &&
      monthlyResource.data?.year === year &&
      !monthlyResource.loading &&
      !monthlyResource.error
    )
      return;
    await monthlyResource.run(async () => ({
      year,
      buckets: (
        await listDailyAggregates("month", year ? { date: year } : {}, {
          forceRefresh,
        })
      ).buckets,
    }));
  }

  async function loadBounds() {
    await boundsResource.run(getDailyBounds);
    if (options.gran() === "day" && !options.selectedMonth())
      await loadDays(options.activeMonth());
  }

  // The newest row may carry no ring data at all (a metrics-only day has no
  // summary row, so its ring is null), so the resource returns the latest
  // day that actually carries a ring: the newest row, or the first older
  // one within a short walk back through the keyset pages. null means the
  // scanned window holds no ring day, and the page renders the shared
  // empty note instead of a vanished hero.
  async function loadLatestDay(forceRefresh = false) {
    await latestDayResource.run(async () => {
      const first = await listDaily({ limit: 1 }, { forceRefresh });
      const head = first.items[0] ?? null;
      if (head?.ring != null) return head;
      if (!first.has_more || !first.next_cursor) return null;
      let cursor: string = first.next_cursor;
      for (let page = 0; page < LATEST_RING_SCAN_MAX_PAGES; page++) {
        const batch = await listDaily(
          { limit: LATEST_RING_SCAN_LIMIT, cursor },
          { forceRefresh },
        );
        const ringed = batch.items.find((row) => row.ring != null);
        if (ringed) return ringed;
        if (!batch.has_more || !batch.next_cursor) return null;
        cursor = batch.next_cursor;
      }
      return null;
    });
  }

  async function loadYearly(forceRefresh = false) {
    const year = options.selectedYear();
    if (
      !forceRefresh &&
      yearlyResource.data?.year === year &&
      !yearlyResource.loading &&
      !yearlyResource.error
    )
      return;
    await yearlyResource.run(async () => ({
      year,
      buckets: (
        await listDailyAggregates("year", year ? { date: year } : {}, {
          forceRefresh,
        })
      ).buckets,
    }));
  }

  async function loadDays(month: string, forceRefresh = false) {
    if (
      !month ||
      (!forceRefresh &&
        daysResource.data?.month === month &&
        !daysResource.loading &&
        !daysResource.error)
    )
      return;
    const bounds = scopeBounds(parseCalendarScope(month)!);
    if (!bounds) return;
    const result = await daysResource.run(async () => ({
      month,
      rows: (await listDaily({ date: month, limit: 31 }, { forceRefresh }))
        .items,
    }));
    if (result) options.setRange(bounds.from, bounds.to);
  }

  async function hardRefresh() {
    await Promise.all([
      loadMonthly(true),
      loadLatestDay(true),
      options.gran() === "year" ? loadYearly(true) : Promise.resolve(),
      options.gran() === "day" && options.activeMonth()
        ? loadDays(options.activeMonth(), true)
        : Promise.resolve(),
    ]);
  }

  async function retrySeries() {
    const gran = options.gran();
    if (gran === "day") await loadDays(options.activeMonth());
    else if (gran === "year") await loadYearly();
    else await loadMonthly();
  }

  return {
    monthlyResource,
    yearlyResource,
    daysResource,
    boundsResource,
    latestDayResource,
    loadMonthly,
    loadYearly,
    loadDays,
    loadBounds,
    loadLatestDay,
    hardRefresh,
    retrySeries,
  };
}
