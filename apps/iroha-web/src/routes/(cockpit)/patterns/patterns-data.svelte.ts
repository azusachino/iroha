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

  async function loadLatestDay(forceRefresh = false) {
    await latestDayResource.run(async () => {
      const result = await listDaily({ limit: 1 }, { forceRefresh });
      return result.items[0] ?? null;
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
