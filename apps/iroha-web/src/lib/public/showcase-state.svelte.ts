import { page } from "$app/state";
import { onMount, untrack } from "svelte";
import { yearOptionsInRange } from "@iroha/shared/format/month";

import {
  activeDaysFromActivities,
  filterByYearAndSport,
  yearsFromActivities,
} from "$lib/public/aggregate";
import type {
  PublicSortEntry,
  PublicSortKey,
} from "$lib/public/showcase-helpers";
import { displayActivityTitle } from "$lib/public/showcase-helpers";
import { publicPartPath } from "$lib/public/scope";
import type {
  Activity,
  Meta,
  ShowcaseInitialData,
  Summary,
} from "$lib/public/types";

import { createRoutesPart } from "./showcase-routes.svelte";
import { createShowcaseTabs } from "./showcase-tabs.svelte";
import { createActivitySelection } from "./showcase-selection.svelte";
import {
  distanceSubFor,
  distanceValueFor,
  monthMetricFor,
  monthSlotsFor,
  monthlyAllFor,
  nextSorting,
  routeReadingsFor,
  scopeOptionsFor,
  selectedYearRunningTotalsFor,
  selectedYearTotalsFor,
  sortedActivitiesFor,
  sportBucketsFor,
  sportMaxFor,
  summaryContextFor,
} from "./showcase-view";

// All state, effects, and data loading for the public archive. The template
// owns the layout; this owns what each panel and the header read.
export function createShowcaseState(
  readInitialData: () => ShowcaseInitialData | undefined,
  // The extra tab the effective language contributes via the public registry.
  extraSection?: { id: string; label: string; context: string },
) {
  // The archive takes the server's initial payload once; later years arrive
  // through loadData, so the prop is read at creation only.
  const initialData = untrack(readInitialData);
  let summary = $state<Summary | null>(
    untrack(() => initialData?.summary ?? null),
  );
  let activities = $state<Activity[]>(
    untrack(() =>
      Array.isArray(initialData?.activities) ? initialData.activities : [],
    ),
  );
  let meta = $state<Meta>(
    untrack(() => initialData?.meta ?? { generated_at: "" }),
  );
  let loading = $state(
    untrack(() => !initialData?.summary && !initialData?.error),
  );
  let loadError = $state<string | null>(
    untrack(() => initialData?.error ?? null),
  );

  // The archive browses one year at a time (#265). Every part is fetched for
  // this scope, and a scope change reloads the parts that are already loaded.
  let scope = $state<string>(
    untrack(
      () =>
        initialData?.scope ??
        String(initialData?.meta?.years?.[0]?.year ?? new Date().getFullYear()),
    ),
  );

  const years = $derived<string[]>(
    meta.years?.length
      ? meta.years.map((year) => String(year.year))
      : yearsFromActivities(activities),
  );
  // The run tab reads one year of activities at a time, and that year is the
  // page scope: the client no longer filters a multi-year payload.
  let selectedYear = $state<string>(
    untrack(() => {
      const initial =
        initialData?.scope ??
        String(initialData?.meta?.years?.[0]?.year ?? new Date().getFullYear());
      return /^\d{4}$/.test(initial) ? initial : "";
    }),
  );

  const routesPart = createRoutesPart(() => scope);
  const tabs = createShowcaseTabs({
    scope: () => scope,
    meta: () => meta,
    extraSection,
  });

  const activeDays = $derived(activeDaysFromActivities(activities));
  const latestDay = $derived(
    activities[0]?.started_at.slice(0, 10) ??
      new Date().toISOString().slice(0, 10),
  );

  let sportFilter = $state<string | null>(null);
  let cityFilter = $state<string | null>(null);
  const selection = createActivitySelection({
    activities: () => activities,
    search: () => page.url.search,
  });

  function toggleSport(sport: string) {
    sportFilter = sportFilter === sport ? null : sport;
    cityFilter = null;
    visibleCount = batchSize;
  }

  function toggleCity(city: string) {
    cityFilter = cityFilter === city ? null : city;
  }

  function clearCity() {
    cityFilter = null;
  }

  const summaryContext = $derived(summaryContextFor(selectedYear, sportFilter));
  const selectedYearTotals = $derived(
    selectedYearTotalsFor(activities, selectedYear, sportFilter),
  );
  const selectedYearRunningTotals = $derived(
    selectedYearRunningTotalsFor(activities, selectedYear),
  );
  const distanceSub = $derived(distanceSubFor(selectedYearRunningTotals));
  const distanceValue = $derived(distanceValueFor(selectedYearRunningTotals));
  const monthlyAll = $derived(monthlyAllFor(activities, sportFilter));
  const monthSlots = $derived(monthSlotsFor(selectedYear, monthlyAll));
  const monthMetric = $derived(monthMetricFor(monthSlots));
  const sportBuckets = $derived(sportBucketsFor(activities, selectedYear));
  const sportMax = $derived(sportMaxFor(sportBuckets));
  const routeReadings = $derived(
    routeReadingsFor(routesPart.routes, selectedYear, sportFilter, cityFilter),
  );

  let sorting = $state<PublicSortEntry[]>([{ id: "started_at", desc: true }]);
  const batchSize = 50;
  let visibleCount = $state(batchSize);
  const filteredActivities = $derived(
    filterByYearAndSport(activities, selectedYear, sportFilter),
  );
  const sortedActivities = $derived(
    sortedActivitiesFor(activities, selectedYear, sportFilter, sorting),
  );
  const visibleActivities = $derived(sortedActivities.slice(0, visibleCount));
  const hasMoreActivities = $derived(visibleCount < sortedActivities.length);

  function toggleSort(id: PublicSortKey, event: MouseEvent) {
    sorting = nextSorting(sorting, id, event.shiftKey, filteredActivities[0]);
  }

  function loadMore() {
    visibleCount = Math.min(visibleCount + batchSize, sortedActivities.length);
  }

  function loadMoreNearBottom() {
    if (!hasMoreActivities) return;
    const remaining =
      document.documentElement.scrollHeight -
      (window.scrollY + window.innerHeight);
    if (remaining < 600) loadMore();
  }

  $effect(() => {
    if (selection.selectedActivityId) routesPart.ensureLoaded();
  });

  // The selector offers the calendar years the archive holds. The undated
  // bucket is not one: undated records have no year to be listed under, so each
  // media panel reaches its own from a group inside that panel.
  const scopeOptions = $derived(scopeOptionsFor(years));

  function selectScope(next: string) {
    if (next === scope) return;
    scope = next;
    selectedYear = next;
    sportFilter = null;
    cityFilter = null;
    visibleCount = batchSize;
    selection.clear();
    tabs.reloadParts();
    routesPart.reset();
    void loadData();
  }

  async function loadData() {
    // Only a first load owns the page: a year change is a quiet refetch, and
    // flipping this would replace every panel (and lose the reader's own state)
    // on each scope change.
    if (!summary && activities.length === 0) loading = true;
    loadError = null;
    const scoped = scope;
    try {
      const get = async (part: string) => {
        const response = await fetch(publicPartPath(part, scoped));
        if (!response.ok)
          throw new Error("Public activity data is temporarily unavailable.");
        return response.json();
      };
      const [s, a, m] = await Promise.all([
        get("summary"),
        get("activities"),
        get("meta"),
      ]);
      if (scoped !== scope) return; // a newer year won the race
      summary = s as Summary | null;
      activities = Array.isArray(a) ? (a as Activity[]) : [];
      meta = m as Meta;
      // A year with no records must not become the archive's default: if the
      // index does not offer the year we asked for, adopt the newest year it
      // does offer and read that one instead of showing an empty archive.
      const offered = meta.years?.map((entry) => String(entry.year)) ?? [];
      if (offered.length > 0 && !offered.includes(scoped)) {
        scope = offered[0];
        selectedYear = offered[0];
        tabs.reloadParts();
        routesPart.reset();
        void loadData();
        return;
      }
    } catch {
      if (scoped === scope) {
        loadError =
          "Public activity data is temporarily unavailable. No activity totals can be shown.";
      }
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    if (!initialData?.summary && !initialData?.error) {
      void loadData();
    }
    routesPart.ensureLoaded();
    window.addEventListener("scroll", loadMoreNearBottom, { passive: true });
    return () => window.removeEventListener("scroll", loadMoreNearBottom);
  });

  return {
    get loading() {
      return loading;
    },
    get loadError() {
      return loadError;
    },
    get summary() {
      return summary;
    },
    get activities() {
      return activities;
    },
    get meta() {
      return meta;
    },
    get scope() {
      return scope;
    },
    get selectedYear() {
      return selectedYear;
    },
    get scopeOptions() {
      return scopeOptions;
    },
    get years() {
      return years;
    },
    get tabs() {
      return tabs;
    },
    get archiveSections() {
      return tabs.archiveSections;
    },
    get archiveTab() {
      return tabs.archiveTab;
    },
    set archiveTab(value: string) {
      tabs.archiveTab = value;
    },
    get activeMedia() {
      return tabs.activeMedia;
    },
    get sportFilter() {
      return sportFilter;
    },
    get cityFilter() {
      return cityFilter;
    },
    get selection() {
      return selection;
    },
    get selectedActivity() {
      return selection.selectedActivity;
    },
    get selectedActivityId() {
      return selection.selectedActivityId;
    },
    get selectedActivityDetail() {
      return selection.selectedActivityDetail;
    },
    get confirmedMissingActivityId() {
      return selection.confirmedMissingActivityId;
    },
    get activeDays() {
      return activeDays;
    },
    get latestDay() {
      return latestDay;
    },
    get summaryContext() {
      return summaryContext;
    },
    get selectedYearTotals() {
      return selectedYearTotals;
    },
    get distanceSub() {
      return distanceSub;
    },
    get distanceValue() {
      return distanceValue;
    },
    get selectedYearRunningTotals() {
      return selectedYearRunningTotals;
    },
    get monthlyAll() {
      return monthlyAll;
    },
    get monthSlots() {
      return monthSlots;
    },
    get monthMetric() {
      return monthMetric;
    },
    get sportBuckets() {
      return sportBuckets;
    },
    get sportMax() {
      return sportMax;
    },
    get routeReadings() {
      return routeReadings;
    },
    get routes() {
      return routesPart.routes;
    },
    get routesLoading() {
      return routesPart.routesLoading;
    },
    get routesSectionEl() {
      return routesPart.routesSectionEl;
    },
    set routesSectionEl(value: HTMLElement | undefined) {
      routesPart.routesSectionEl = value;
    },
    get sorting() {
      return sorting;
    },
    get visibleActivities() {
      return visibleActivities;
    },
    get sortedActivities() {
      return sortedActivities;
    },
    get filteredActivities() {
      return filteredActivities;
    },
    get hasMoreActivities() {
      return hasMoreActivities;
    },
    displayActivityTitle,
    navigateArchiveTabs: tabs.navigateArchiveTabs,
    activityHref: selection.activityHref,
    undatedCount: tabs.undatedCount,
    undatedStartsOpen: tabs.undatedStartsOpen,
    openUndated: tabs.openUndated,
    toggleSport,
    toggleCity,
    clearCity,
    toggleSort,
    loadMore,
    selectScope,
    loadData,
  };
}

export type ShowcaseState = ReturnType<typeof createShowcaseState>;
