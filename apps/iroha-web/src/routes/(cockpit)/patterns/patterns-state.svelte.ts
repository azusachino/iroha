import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import type { DailyAggregateBucket, DailyRow } from "$lib/api";
import type { Ring } from "@iroha/shared/theme-ui/components/RingGauge.svelte";
import { activityRings } from "@iroha/shared/theme-ui/components/RingGauge";
import type { SmallMultiple } from "@iroha/shared/theme-ui/components/DailySmallMultiples.svelte";
import {
  formatDateOnly,
  formatMonth as formatCanonicalMonth,
} from "$lib/format";
import { currentYear } from "@iroha/shared/format/month";
import {
  currentCalendarScope,
  parseCalendarScope,
  readCalendarScope,
  scopeFromParts,
  serializeCalendarScope,
  writeCalendarScope,
  type DateBounds,
} from "@iroha/shared/format/scope";
import { IROHA_TIMEZONE } from "$lib/config";
import { createAsyncResource } from "$lib/asyncResource.svelte";

import { createPatternsData } from "./patterns-data.svelte";

import {
  activeMonthFor,
  granFromSearch,
  readPatternsFromSearch,
  availableMonthsFor,
  availableYearsFor,
  periodLabelFor,
  seriesRetryLabelFor,
} from "./patterns-period";
import {
  chronoRows,
  formatNumber,
  trendChartsFor,
  type Disp,
  type Gran,
} from "./patterns-table";

// All state, derivations, and data loading for the Patterns route, kept out
// of the .svelte file so the template isn't interleaved with ~450 lines of
// business logic. `theme` (a Svelte context lookup) stays in the component.
export function createPatternsState() {
  const data = createPatternsData({
    gran: () => gran,
    selectedYear: () => selectedYear,
    selectedMonth: () => selectedMonth,
    activeMonth: () => activeMonth,
    setRange: (from, to) => {
      rangeFrom = from;
      rangeTo = to;
    },
  });
  const {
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
  } = data;

  const monthly = $derived(monthlyResource.data?.buckets ?? []);
  const yearly = $derived(yearlyResource.data?.buckets ?? []);
  const dayRows = $derived(daysResource.data?.rows ?? []);
  const latestDay = $derived(latestDayResource.data ?? null);
  const error = $derived(
    monthlyResource.error ??
      latestDayResource.error ??
      yearlyResource.error ??
      daysResource.error ??
      null,
  );
  function granFromUrl(): Gran {
    return granFromSearch(page.url.searchParams);
  }

  let gran = $state<Gran>(granFromUrl());
  // Set directly by drilling into a bar/row (see drillIntoPeriod), and reset
  // to "" -- meaning "default to the latest" -- by the day/month/year tabs
  // themselves, so a tab always means "zoom all the way out to this level."
  const defaultScope = currentCalendarScope("year", new Date(), IROHA_TIMEZONE);
  const requestedScope = readCalendarScope(page.url.searchParams, {
    fallback: defaultScope,
    allowDay: false,
  });
  const initialMonth =
    requestedScope.kind === "month"
      ? (serializeCalendarScope(requestedScope) as string)
      : "";
  const initialYear =
    requestedScope.kind === "year" || requestedScope.kind === "month"
      ? String(requestedScope.year)
      : requestedScope.kind === "lifetime"
        ? ""
        : currentYear(new Date(), IROHA_TIMEZONE);
  let selectedMonth = $state(initialMonth);
  let selectedYear = $state(initialYear);
  let rangeFrom = $state<string | undefined>(undefined);
  let rangeTo = $state<string | undefined>(undefined);
  const seriesResource = $derived(
    gran === "day"
      ? daysResource
      : gran === "year"
        ? yearlyResource
        : monthlyResource,
  );
  const seriesAvailable = $derived(seriesResource.ready);
  const seriesRetryLabel = $derived(seriesRetryLabelFor(gran));

  // The real data range (fetched once, independent of the current
  // selection/granularity) -- drives which years/months are navigable, as
  // a continuous range rather than only the periods with a chart bucket.
  // That's what lets `scopedYear`/`scopedMonth` below equal the real
  // selection whenever it's genuinely within history, instead of silently
  // substituting whatever period happens to have data.
  const dailyBounds = $derived(boundsResource.data ?? {});
  const availableYears = $derived(availableYearsFor(dailyBounds, selectedYear));
  const availableMonths = $derived(
    availableMonthsFor(dailyBounds, selectedYear),
  );
  const scopedYear = $derived(selectedYear);
  const activeYear = $derived(scopedYear || availableYears[0] || "");
  const monthsInScope = $derived(
    availableMonths.filter((month) => month.startsWith(activeYear)),
  );
  const periodYears = $derived(
    availableYears.map((year) => ({ value: year, label: year })),
  );
  const periodMonths = $derived(
    monthsInScope.map((month) => ({
      value: month,
      label: formatCanonicalMonth(month),
    })),
  );
  const scopedMonth = $derived(
    selectedMonth.startsWith(activeYear) ? selectedMonth : "",
  );
  const activeMonth = $derived(
    activeMonthFor(scopedMonth, monthsInScope, activeYear, dailyBounds),
  );
  const periodLabel = $derived(
    periodLabelFor(
      gran,
      scopedYear,
      scopedMonth,
      activeYear,
      activeMonth,
      (m) => formatCanonicalMonth(m),
    ),
  );

  // Hero uses the latest day that actually carries ring data, independent
  // of the chosen granularity -- loadLatestDay walks back past ring-less
  // rows (a metrics-only day), and reports null when the scanned window
  // has none, which the compositions render as the shared empty note.
  const latestRingDay = $derived(latestDay);
  const latestRing = $derived(latestRingDay?.ring);
  // The rings carry their own provenance from the read model -- recorded,
  // carried with the day it was recorded, or a trailing median -- so this page
  // no longer infers a goal by scanning older rows.
  const ringData = $derived<Ring[]>(
    latestRing ? activityRings(latestRing) : [],
  );

  // Chronological (oldest→newest) for sparklines; table is its reverse.
  const chrono = $derived<Disp[]>(
    chronoRows({
      gran,
      dayRows,
      daysMonth: daysResource.data?.month ?? "",
      monthly,
      monthlyYear: monthlyResource.data?.year || "",
      activeYear,
      scopedMonth,
      yearly,
      yearlyYear: yearlyResource.data?.year || "",
    }),
  );
  const table = $derived(chrono.toReversed());
  const aggregated = $derived(gran !== "day");
  const trendCharts = $derived(trendChartsFor(chrono));
  const fmt = formatNumber;

  // A day/month/year tab always means "zoom all the way out to this level" --
  // reset any scope a bar/row click drilled into, rather than keeping it.
  async function changeGranularity(value: Gran) {
    gran = value;
    if (value === "year") await loadYearly();
    if (value === "day") await loadDays(activeMonth);
    syncUrl();
  }

  function selectYear(value: string) {
    selectedYear = value;
    selectedMonth = "";
    void loadMonthly();
    if (gran === "year") void loadYearly();
    if (gran === "day") void loadDays(activeMonth);
    syncUrl();
  }

  function selectMonth(value: string) {
    selectedMonth = value;
    if (value && selectedYear !== value.slice(0, 4)) {
      selectedYear = value.slice(0, 4);
      void loadMonthly();
      if (gran === "year") void loadYearly();
    }
    if (gran === "day") void loadDays(activeMonth);
    syncUrl();
  }

  function syncUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set("gran", gran);
    writeCalendarScope(
      url.searchParams,
      scopedMonth
        ? (parseCalendarScope(scopedMonth) ?? scopeFromParts(scopedYear))
        : scopeFromParts(scopedYear),
    );
    if (url.search !== window.location.search) replaceState(url, page.state);
  }

  // Clicking a bar or table row zooms in one level: a year scopes month
  // view to it, a month scopes day view to it. Day is already the finest
  // granularity, so a day period has nothing further to drill into.
  function drillIntoPeriod(period: string) {
    if (gran === "year") {
      selectedYear = period;
      gran = "month";
    } else if (gran === "month") {
      selectedYear = period.slice(0, 4);
      selectedMonth = period;
      gran = "day";
      void loadDays(period);
    }
    syncUrl();
  }

  function drillIntoIndex(index: number) {
    const period = chrono[index]?.period;
    if (period) drillIntoPeriod(period);
  }

  onMount(() => {
    syncUrl();
    void loadMonthly();
    void loadLatestDay();
    void loadBounds();
    if (gran === "year") void loadYearly();
    if (gran === "day" && selectedMonth) void loadDays(selectedMonth);

    const handlePopState = () => {
      const {
        gran: urlGran,
        year: urlYear,
        month: urlMonth,
      } = readPatternsFromSearch(page.url.searchParams, defaultScope);

      if (
        urlGran !== gran ||
        urlYear !== selectedYear ||
        urlMonth !== selectedMonth
      ) {
        gran = urlGran;
        selectedYear = urlYear;
        selectedMonth = urlMonth;
        if (gran === "year") void loadYearly();
        if (gran === "day" && selectedMonth) void loadDays(selectedMonth);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  });

  const observedScope = $derived(
    gran === "day"
      ? (daysResource.data?.month ?? "Unavailable")
      : gran === "year"
        ? yearlyResource.data?.year || "Lifetime"
        : scopedMonth &&
            scopedMonth.startsWith(monthlyResource.data?.year || activeYear)
          ? scopedMonth
          : `${monthlyResource.data?.year || activeYear} · all months`,
  );
  // Only the resources the current granularity actually fetches -- yearly
  // and day-row resources are never run outside their own tab, so including
  // them unconditionally would leave the boundary waiting on data that's
  // never coming.
  const activeResources = $derived(
    gran === "year"
      ? [monthlyResource, latestDayResource, yearlyResource]
      : gran === "day"
        ? [monthlyResource, latestDayResource, daysResource]
        : [monthlyResource, latestDayResource],
  );

  return {
    get gran() {
      return gran;
    },
    get seriesResource() {
      return seriesResource;
    },
    get latestDayResource() {
      return latestDayResource;
    },
    get boundsResource() {
      return boundsResource;
    },
    get seriesAvailable() {
      return seriesAvailable;
    },
    get seriesRetryLabel() {
      return seriesRetryLabel;
    },
    get observedScope() {
      return observedScope;
    },
    retrySeries,
    loadLatestDay,
    loadBounds,
    get error() {
      return error;
    },
    get chrono() {
      return chrono;
    },
    get table() {
      return table;
    },
    get aggregated() {
      return aggregated;
    },
    get trendCharts() {
      return trendCharts;
    },
    get ringData() {
      return ringData;
    },
    get latestRingDay() {
      return latestRingDay;
    },
    get dayRows() {
      return dayRows;
    },
    get activeResources() {
      return activeResources;
    },
    get periodYears() {
      return periodYears;
    },
    get periodMonths() {
      return periodMonths;
    },
    get selectedYear() {
      return selectedYear;
    },
    get selectedMonth() {
      return selectedMonth;
    },
    get activeYear() {
      return activeYear;
    },
    get activeMonth() {
      return activeMonth;
    },
    get dailyBounds() {
      return dailyBounds;
    },
    get rangeFrom() {
      return rangeFrom;
    },
    get rangeTo() {
      return rangeTo;
    },
    get periodLabel() {
      return periodLabel;
    },
    changeGranularity,
    selectYear,
    selectMonth,
    hardRefresh,
    drillIntoPeriod,
    drillIntoIndex,
    fmt,
  };
}
