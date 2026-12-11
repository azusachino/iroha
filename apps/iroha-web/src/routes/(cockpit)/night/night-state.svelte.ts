import { onMount } from "svelte";
import { page } from "$app/state";
import {
  getSleepBounds,
  listSleepAggregates,
  type SleepAggregateBucket,
} from "$lib/api";
import { currentYear, yearOptionsInRange } from "@iroha/shared/format/month";
import {
  currentCalendarScope,
  readCalendarScope,
  serializeCalendarScope,
  type DateBounds,
} from "@iroha/shared/format/scope";
import { IROHA_TIMEZONE } from "$lib/config";
import { createAsyncResource } from "$lib/asyncResource.svelte";

import {
  activeStageSecondsFor,
  architectureStagesFor,
  availableSummaryFor,
  averageAsleepFor,
  averageEfficiencyFor,
  heroEyebrowFor,
  monthMaxAsleepFor,
  yearMaxSessionsFor,
  focusedBucketFor,
  formatPeriod,
  nightsHeadingFor,
  periodMonthOptions,
  periodYearOptions,
  rollupBucketsFor,
  sleepSummaryFor,
  visibleMonthBuckets,
  visibleYearBuckets,
} from "./night-buckets";
import {
  readPeriodFromSearch,
  syncPeriodUrl as writePeriodUrl,
} from "./night-url";
import { createNightSessions } from "./night-sessions.svelte";

// All state, derivations, and data loading for the Night route, kept out of
// the .svelte file so the template isn't interleaved with ~350 lines of
// business logic. `theme` (a Svelte context lookup) stays in the component.
export function createNightState() {
  const PAGE_SIZE = 31;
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

  let selectedYear = $state(initialYear);
  let selectedMonth = $state(initialMonth);
  const night = createNightSessions({
    pageSize: PAGE_SIZE,
    scope: () => selectedScope(),
  });
  const sessionsResource = night.sessionsResource;
  const yearResource = createAsyncResource<SleepAggregateBucket[]>();
  const monthResource = createAsyncResource<SleepAggregateBucket[]>();
  const lifetimeResource = createAsyncResource<SleepAggregateBucket[]>();
  const boundsResource = createAsyncResource<DateBounds>();
  const aggregatesResource = $derived(
    selectedMonth
      ? monthResource
      : selectedYear
        ? yearResource
        : lifetimeResource,
  );
  let loadMoreSentinel = $state<HTMLDivElement>();
  let nightListContainer = $state<HTMLDivElement>();
  const yearBuckets = $derived(yearResource.data ?? []);
  const monthBuckets = $derived(monthResource.data ?? []);
  const lifetimeBucket = $derived(lifetimeResource.data?.[0] ?? null);
  // The real data range (fetched once, independent of the current
  // selection) -- drives the picker option lists and arrow-key clamping.
  // yearBuckets/monthBuckets above stay chart data; this is navigation only.
  const bounds = $derived(boundsResource.data ?? {});
  let selectedStage = $state("Core");
  let hoveredStage = $state<string | null>(null);

  const loadedMainSleep = $derived(
    night.sessions.filter((session) => session.is_main_sleep),
  );
  const monthlyBuckets = $derived(monthBuckets.toReversed());
  const yearlyBuckets = $derived(yearBuckets.toReversed());
  const periodYears = $derived(periodYearOptions(bounds, selectedYear));
  const periodMonths = $derived(
    periodMonthOptions(selectedYear, selectedMonth, bounds),
  );
  const visibleYears = $derived(
    visibleYearBuckets(yearlyBuckets, selectedYear),
  );
  const visibleMonths = $derived(
    visibleMonthBuckets(monthlyBuckets, selectedYear, selectedMonth),
  );
  const focusedBucket = $derived(
    focusedBucketFor(monthBuckets, yearBuckets, selectedMonth, selectedYear),
  );
  const isPeriodFiltered = $derived(selectedYear !== "");
  const sleepSummary = $derived(
    sleepSummaryFor(
      { monthBuckets, yearBuckets, lifetimeBucket },
      selectedMonth,
      selectedYear,
      aggregatesResource.data != null,
    ),
  );
  const availableSummary = $derived(
    availableSummaryFor(sleepSummary, {
      selectedYear,
      hasYearInventory: yearResource.data != null,
      yearBuckets: yearResource.data ?? [],
      hasLifetimeInventory: lifetimeResource.data != null,
      lifetimeBucket,
    }),
  );
  const sleepScope = $derived(selectedMonth || selectedYear || "Lifetime");
  const rollupGranularity = $derived<"month" | "year">(
    selectedYear === "" ? "year" : "month",
  );
  const rollupBuckets = $derived(
    rollupBucketsFor(monthBuckets, yearBuckets, selectedMonth, selectedYear),
  );
  const averageAsleep = $derived(averageAsleepFor(sleepSummary));
  const averageEfficiency = $derived(averageEfficiencyFor(sleepSummary));
  const heroEyebrow = $derived(
    heroEyebrowFor({
      isPeriodFiltered,
      wakeDate: night.selected?.wake_date ?? null,
      selectedMonth,
      selectedYear,
    }),
  );
  const nightsHeading = $derived(nightsHeadingFor(selectedMonth));
  const monthMaxAsleep = $derived(monthMaxAsleepFor(monthBuckets));
  const yearMaxSessions = $derived(yearMaxSessionsFor(yearBuckets));
  const architectureStages = $derived(architectureStagesFor(night.selected));
  const activeStage = $derived(hoveredStage ?? selectedStage);
  const activeStageSeconds = $derived(
    activeStageSecondsFor(activeStage, night.selected),
  );

  function syncPeriodUrl() {
    writePeriodUrl(selectedYear, selectedMonth);
  }

  function selectedScope(): { date?: string } {
    if (selectedMonth !== "") return { date: selectedMonth };
    if (selectedYear !== "") return { date: selectedYear };
    return {};
  }

  async function loadSessions(append = false, forceRefresh = false) {
    await night.loadSessions(append, forceRefresh);
  }

  async function hardRefresh() {
    await Promise.all([
      loadSessions(false, true),
      loadAggregates("year", true),
      loadAggregates("month", true),
      loadAggregates("lifetime", true),
    ]);
  }

  function changeYear(value: string) {
    selectedYear = value;
    selectedMonth = "";
    syncPeriodUrl();
    void loadSessions(false);
  }

  function changeMonth(value: string) {
    selectedMonth = value;
    if (value) selectedYear = value.slice(0, 4);
    syncPeriodUrl();
    void loadSessions(false);
  }

  $effect(() => {
    if (!loadMoreSentinel || !night.hasMore || night.loadMoreError) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          !night.loadMoreError &&
          entries.some((entry) => entry.isIntersecting)
        )
          void loadSessions(true);
      },
      { root: nightListContainer ?? null, rootMargin: "120px" },
    );
    observer.observe(loadMoreSentinel);
    return () => observer.disconnect();
  });

  async function loadAggregates(
    granularity: "year" | "month" | "lifetime",
    forceRefresh = false,
  ) {
    const resource =
      granularity === "year"
        ? yearResource
        : granularity === "month"
          ? monthResource
          : lifetimeResource;
    await resource.run(
      async () =>
        (await listSleepAggregates(granularity, {}, { forceRefresh })).buckets,
    );
  }

  async function loadBounds() {
    const result = await boundsResource.run(getSleepBounds);
    if (!result) return;
    const before = selectedScope().date;
    const validYears = new Set(yearOptionsInRange(result));
    if (validYears.size && selectedYear && !validYears.has(selectedYear)) {
      selectedYear = "";
      selectedMonth = "";
    } else if (
      result.min &&
      selectedMonth &&
      !periodMonths.some((option) => option.value === selectedMonth)
    )
      selectedMonth = "";
    syncPeriodUrl();
    if (before !== selectedScope().date) void loadSessions(false);
  }

  onMount(() => {
    void loadBounds();
    for (const granularity of ["year", "month", "lifetime"] as const)
      void loadAggregates(granularity);
    void loadSessions(false);
  });

  // Re-read URL searchParams on browser history popstate (e.g. Back button)
  onMount(() => {
    const handlePopState = () => {
      const { year: urlYear, month: urlMonth } = readPeriodFromSearch(
        page.url.searchParams,
        defaultScope,
      );

      if (urlYear !== selectedYear || urlMonth !== selectedMonth) {
        selectedYear = urlYear;
        selectedMonth = urlMonth;
        void loadSessions(false);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  });

  return {
    sessionsResource,
    yearResource,
    monthResource,
    lifetimeResource,
    boundsResource,
    get aggregatesResource() {
      return aggregatesResource;
    },
    get availableSummary() {
      return availableSummary;
    },
    get recordsScope() {
      return sessionsResource.data
        ? sessionsResource.data.date || "Lifetime"
        : "";
    },
    loadAggregates,
    loadBounds,
    hardRefresh,
    get sessions() {
      return night.sessions;
    },
    get selected() {
      return night.selected;
    },
    get loadingMore() {
      return night.loadingMore;
    },
    get loadMoreError() {
      return night.loadMoreError;
    },
    get hasMore() {
      return night.hasMore;
    },
    get loadMoreSentinel() {
      return loadMoreSentinel;
    },
    set loadMoreSentinel(value: HTMLDivElement | undefined) {
      loadMoreSentinel = value;
    },
    get nightListContainer() {
      return nightListContainer;
    },
    set nightListContainer(value: HTMLDivElement | undefined) {
      nightListContainer = value;
    },
    get yearBuckets() {
      return yearBuckets;
    },
    get bounds() {
      return bounds;
    },
    get selectedYear() {
      return selectedYear;
    },
    get selectedMonth() {
      return selectedMonth;
    },
    get selectedStage() {
      return selectedStage;
    },
    set selectedStage(value: string) {
      selectedStage = value;
    },
    set hoveredStage(value: string | null) {
      hoveredStage = value;
    },
    get loadedMainSleep() {
      return loadedMainSleep;
    },
    get periodYears() {
      return periodYears;
    },
    get periodMonths() {
      return periodMonths;
    },
    get visibleYears() {
      return visibleYears;
    },
    get visibleMonths() {
      return visibleMonths;
    },
    get focusedBucket() {
      return focusedBucket;
    },
    get sleepSummary() {
      return sleepSummary;
    },
    get sleepScope() {
      return sleepScope;
    },
    get rollupGranularity() {
      return rollupGranularity;
    },
    get rollupBuckets() {
      return rollupBuckets;
    },
    get averageAsleep() {
      return averageAsleep;
    },
    get averageEfficiency() {
      return averageEfficiency;
    },
    get heroEyebrow() {
      return heroEyebrow;
    },
    get nightsHeading() {
      return nightsHeading;
    },
    get monthMaxAsleep() {
      return monthMaxAsleep;
    },
    get yearMaxSessions() {
      return yearMaxSessions;
    },
    get architectureStages() {
      return architectureStages;
    },
    get activeStage() {
      return activeStage;
    },
    get activeStageSeconds() {
      return activeStageSeconds;
    },
    changeYear,
    changeMonth,
    selectSession: night.selectSession,
    loadSessions,
    formatPeriod,
  };
}
