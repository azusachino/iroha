import { onMount, untrack } from "svelte";
import { page } from "$app/state";
import {
  getActivityBounds,
  getActivitySummary,
  getMetricSeries,
  listActivities,
  type Activity,
  type ActivitySummary,
  type ListActivitiesParams,
  type MetricSeriesResponse,
  type Page as ActivityPage,
} from "$lib/api";
import type { ActivitySummaryTotals } from "@iroha/shared/domain/activity";
import {
  monthOptionsInRange,
  yearOptionsInRange,
} from "@iroha/shared/format/month";
import type { DateBounds } from "@iroha/shared/format/scope";
import { IROHA_TIMEZONE } from "$lib/config";
import { createAsyncResource } from "$lib/asyncResource.svelte";

import {
  buildParamsFor,
  chartWindowFor,
  displaySummaryFor,
  matchesScope,
  onMotionPopState,
  metricSport,
  monthsFor,
  readMotionScope,
  scopeLabel,
  summaryTotalsFor,
  syncMotionUrl,
  yearsFor,
} from "./motion-helpers";

// All state, derivations, and data loading for the Motion route, kept out of
// the .svelte file so the template is not interleaved with the query logic.
export function createMotionState() {
  const initialScope = readMotionScope(page.url.searchParams);
  const PAGE_SIZE = 24;
  // Scoped reads follow the selection. `applied` snapshots the records query
  // so "Load more" cannot append a page from a superseded selection.
  let sportType = $state(initialScope.sport);
  let selectedYear = $state(initialScope.year);
  let selectedMonth = $state(initialScope.month);
  let applied = $state<ListActivitiesParams>({});

  type ScopedData<T> = { scope: ListActivitiesParams; value: T };
  const activitiesResource =
    createAsyncResource<ScopedData<ActivityPage<Activity>>>();
  const summaryResource = createAsyncResource<ScopedData<ActivitySummary>>();
  const seriesResource = createAsyncResource<
    ScopedData<{
      distance: MetricSeriesResponse | null;
      duration: MetricSeriesResponse | null;
    }>
  >();
  const pageResource = createAsyncResource<ActivityPage<Activity>>();
  let pageFor = $state<ScopedData<ActivityPage<Activity>> | null>(null);
  const loadingMore = $derived(
    pageFor === activitiesResource.data && pageResource.loading,
  );
  const loadMoreError = $derived(
    pageFor === activitiesResource.data ? pageResource.error : null,
  );
  const cursor = $derived(activitiesResource.data?.value.next_cursor ?? null);
  const hasMore = $derived(activitiesResource.data?.value.has_more ?? false);
  const canLoadMore = $derived(
    hasMore &&
      !activitiesResource.loading &&
      matchesScope(activitiesResource.data, applied),
  );
  const activities = $derived(activitiesResource.data?.value.items ?? []);
  const summary = $derived(summaryResource.data?.value ?? null);
  const activitySeries = $derived(seriesResource.data?.value.distance ?? null);
  const activityDurationSeries = $derived(
    seriesResource.data?.value.duration ?? null,
  );
  const sportOptions = $derived(
    [
      ...new Set(
        [
          sportType,
          ...(summary?.by_sport.map((bucket) => bucket.key) ?? []),
        ].filter(Boolean),
      ),
    ].sort(),
  );

  // The real data range (fetched once, independent of the current
  // selection) -- not "today". A scoped summary request failing (e.g. a
  // stale/tampered URL naming an out-of-range period) must never collapse
  // these option lists, so they never read from `summary`.
  const boundsResource = createAsyncResource<DateBounds>();
  const bounds = $derived(boundsResource.data ?? {});
  const years = $derived(yearsFor(boundsResource.ready, bounds, selectedYear));
  const months = $derived(
    monthsFor(boundsResource.ready, selectedYear, bounds, selectedMonth),
  );

  async function loadBounds() {
    const loaded = await boundsResource.run(() => getActivityBounds());
    if (!loaded) return;
    const previous = buildParams();
    const validYears = new Set(yearOptionsInRange(loaded));
    if (selectedYear && !validYears.has(selectedYear)) {
      selectedYear = "";
      selectedMonth = "";
    } else if (selectedMonth) {
      const validMonths = new Set(
        monthOptionsInRange(selectedYear, loaded).map((option) => option.value),
      );
      if (!validMonths.has(selectedMonth)) selectedMonth = "";
    }
    syncUrl();
    if (previous.date !== buildParams().date) void loadSummary();
  }

  function handleYearChange() {
    if (!selectedYear) {
      selectedMonth = "";
    }
    syncUrl();
    void loadSummary();
  }

  function handleMonthChange() {
    syncUrl();
    void loadSummary();
  }

  function chartWindow() {
    return chartWindowFor({
      selectedYear,
      selectedMonth,
      summaryMonths: (summary?.by_month ?? []).map((bucket) => bucket.key),
      scopeMatches: matchesScope(summaryResource.data, buildParams()),
    });
  }

  async function loadActivitySeries(forceRefresh = false) {
    const window = chartWindow();
    const scope = buildParams();
    if (!window) {
      if (matchesScope(summaryResource.data, scope)) {
        await seriesResource.run(async () => ({
          scope,
          value: { distance: null, duration: null },
        }));
      } else {
        seriesResource.invalidate();
      }
      return;
    }
    const params = {
      ...window,
      timezone: IROHA_TIMEZONE,
      dimensions: sportType ? [`sport:${metricSport(sportType)}`] : [],
    };
    await seriesResource.run(async () => {
      const [distance, duration] = await Promise.all([
        getMetricSeries("movement.distance_m", params, { forceRefresh }),
        getMetricSeries("movement.duration_s", params, { forceRefresh }),
      ]);
      return { scope, value: { distance, duration } };
    });
  }

  function syncUrl() {
    syncMotionUrl(sportType, selectedYear, selectedMonth);
  }

  function buildParams(): ListActivitiesParams {
    return buildParamsFor(sportType, selectedYear, selectedMonth, PAGE_SIZE);
  }

  async function hardRefresh() {
    await Promise.all([
      load(false, true),
      loadSummary(true),
      loadActivitySeries(true),
    ]);
  }

  // Fetch one page. `append` distinguishes a fresh query (replace) from
  // "Load more" (accumulate). Cursor + has_more drive the keyset walk.
  async function load(append: boolean, forceRefresh = false) {
    if (append) {
      const previous = activitiesResource.data;
      if (
        !previous ||
        !hasMore ||
        !cursor ||
        loadingMore ||
        activitiesResource.loading
      )
        return;
      if (!matchesScope(previous, applied)) return;
      pageFor = previous;
      const page = await pageResource.run(() =>
        listActivities({
          ...previous.scope,
          cursor: previous.value.next_cursor!,
        }),
      );
      if (
        !page ||
        activitiesResource.loading ||
        activitiesResource.data !== previous ||
        !matchesScope(previous, applied)
      )
        return;
      activitiesResource.mutate(() => ({
        scope: previous.scope,
        value: { ...page, items: [...previous.value.items, ...page.items] },
      }));
      pageFor = activitiesResource.data;
      return;
    }
    pageResource.invalidate();
    pageFor = null;
    const params = { ...applied };
    const scope = params;
    await activitiesResource.run(async () => ({
      scope,
      value: await listActivities(params, { forceRefresh }),
    }));
  }

  async function loadSummary(forceRefresh = false) {
    const params = buildParams();
    const scope = params;
    await summaryResource.run(async () => ({
      scope,
      value: await getActivitySummary(
        {
          date: params.date,
          sport: params.sport_type || null,
          timezone: IROHA_TIMEZONE,
        },
        { forceRefresh },
      ),
    }));
  }

  const summaryTotals = $derived(
    summaryTotalsFor(summary, summaryResource.data?.scope.date),
  );

  const displaySummary = $derived(displaySummaryFor(summaryTotals));

  // Re-read URL searchParams on browser history popstate (e.g. Back button)
  onMount(() =>
    onMotionPopState((scope) => {
      if (
        scope.sport === sportType &&
        scope.year === selectedYear &&
        scope.month === selectedMonth
      )
        return;
      sportType = scope.sport;
      selectedYear = scope.year;
      selectedMonth = scope.month;
    }),
  );

  // Reactive filtering effect: automatically re-runs query when filter states change.
  $effect(() => {
    const _s = sportType;
    const _y = selectedYear;
    const _m = selectedMonth;

    untrack(() => {
      applied = buildParams();
      void load(false);
    });
  });

  $effect(() => {
    const _s = sportType;
    const _y = selectedYear;
    const _m = selectedMonth;
    const _summary = selectedYear ? null : summaryResource.data;

    untrack(() => {
      void loadActivitySeries();
    });
  });

  onMount(() => {
    void loadSummary();
    void loadBounds();
  });

  // Infinite scroll: when the sentinel below the grid scrolls near the
  // viewport, page the next keyset window automatically. The "Load more"
  // button stays as a manual fallback.
  let sentinel = $state<HTMLElement | null>(null);
  $effect(() => {
    const el = sentinel;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          canLoadMore &&
          !loadingMore &&
          !loadMoreError
        ) {
          void load(true);
        }
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  });

  return {
    activitiesResource,
    summaryResource,
    seriesResource,
    boundsResource,
    get sportType() {
      return sportType;
    },
    set sportType(value: string) {
      sportType = value;
    },
    get selectedYear() {
      return selectedYear;
    },
    set selectedYear(value: string) {
      selectedYear = value;
    },
    get selectedMonth() {
      return selectedMonth;
    },
    set selectedMonth(value: string) {
      selectedMonth = value;
    },
    get sentinel() {
      return sentinel;
    },
    set sentinel(value: HTMLElement | null) {
      sentinel = value;
    },
    get bounds() {
      return bounds;
    },
    get years() {
      return years;
    },
    get months() {
      return months;
    },
    get activities() {
      return activities;
    },
    get summaryTotals() {
      return summaryTotals;
    },
    get displaySummary() {
      return displaySummary;
    },
    get sportOptions() {
      return sportOptions;
    },
    get canLoadMore() {
      return canLoadMore;
    },
    get loadingMore() {
      return loadingMore;
    },
    get loadMoreError() {
      return loadMoreError;
    },
    get activitySeries() {
      return activitySeries;
    },
    get activityDurationSeries() {
      return activityDurationSeries;
    },
    scopeLabel,
    matchesScope,
    buildParams,
    loadBounds,
    loadSummary,
    load,
    loadActivitySeries,
    hardRefresh,
    handleYearChange,
    handleMonthChange,
    syncUrl,
  };
}
