<script lang="ts">
  import { browser } from "$app/env";
  import { page } from "$app/state";
  import { onMount, untrack } from "svelte";
  import {
    activeDaysFromActivities,
    cityGroupsForRoutes,
    filterByYearAndSport,
    monthlyBuckets,
    yearsFromActivities,
  } from "$lib/public/aggregate";
  import {
    formatDateOnly,
    formatDistance,
    formatDuration,
    formatHumanDuration,
    formatMetricValue,
    formatSport,
  } from "$lib/format";
  import {
    MONTH_LABELS,
    buildPublicSportBuckets,
    displayActivityTitle,
    familiesWithRecords,
    populationCaption,
    sortPublicActivities,
    summarizePublicActivities,
    type PublicSortEntry,
    type PublicSortKey,
  } from "$lib/public/showcase-helpers";
  import { createLazyPart } from "$lib/public/lazy-part.svelte";
  import { publicPartPath } from "$lib/public/scope";
  import { createUndatedPart } from "$lib/public/undated-part.svelte";
  import { toMediaRows } from "$lib/public/media";
  import { site } from "$lib/public/site";
  import { nextTabId } from "$lib/tab-keys";
  import { sportColor } from "@iroha/shared/domain/sport";
  import type {
    Activity,
    ActivityDetail as ActivityDetailData,
    Book,
    Meta,
    RouteFeatureCollection,
    Summary,
  } from "$lib/public/types";
  import type { PublicMediaEntry } from "@iroha/shared/domain/public-media";
  import PublicMediaList from "@iroha/shared/theme-ui/components/PublicMediaList.svelte";
  import PublicReading from "@iroha/shared/theme-ui/grapher/PublicReading.svelte";
  import ActivityHeatmap from "@iroha/shared/theme-ui/components/ActivityHeatmap.svelte";
  import MonthlyBarChart from "@iroha/shared/components/MonthlyBarChart.svelte";
  import YearProgressChart from "@iroha/shared/components/YearProgressChart.svelte";
  import SportBadge from "@iroha/shared/components/SportBadge.svelte";
  import StatTile from "@iroha/shared/components/StatTile.svelte";
  import RouteHeader from "@iroha/shared/components/RouteHeader.svelte";
  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";
  import BrandMark from "$lib/components/BrandMark.svelte";
  import PublicRoutesSection from "$lib/components/PublicRoutesSection.svelte";
  import PublicActivityTable from "$lib/components/PublicActivityTable.svelte";

  let {
    initialData,
  }: {
    initialData?: {
      summary?: Summary | null;
      activities?: Activity[];
      meta?: Meta;
      scope?: string;
      error?: string;
    };
  } = $props();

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

  let routes = $state<RouteFeatureCollection>({
    type: "FeatureCollection",
    features: [],
  });
  let routesLoading = $state(true);

  // The archive browses one year at a time (#265). Every part is fetched for
  // this scope, and a scope change reloads the parts that are already loaded.
  let scope = $state<string>(
    untrack(
      () =>
        initialData?.scope ??
        String(initialData?.meta?.years?.[0]?.year ?? new Date().getFullYear()),
    ),
  );

  // Each part below is fetched once, when its tab is first shown.
  const books = createLazyPart<Book>(() => publicPartPath("books", scope));
  // The books panel's undated group is a second, scope-independent part: the
  // Year control offers calendar years only, so an undated book is reachable
  // from the panel that holds reading, never as a year.
  const booksUndated = createUndatedPart<Book>("books");
  let booksSectionEl = $state<HTMLElement>();

  // Media tabs: adding one entry here adds a whole tab, panel and fetch.
  const mediaSections = [
    {
      id: "anime",
      label: "Anime",
      context: "A record of anime watched",
      empty: "No anime records yet.",
      unavailable: "Anime list is temporarily unavailable.",
      part: createLazyPart<PublicMediaEntry>(() =>
        publicPartPath("anime", scope),
      ),
      undated: createUndatedPart<PublicMediaEntry>("anime"),
    },
    {
      id: "games",
      label: "Games",
      context: "A record of games played",
      empty: "No game records yet.",
      unavailable: "Game list is temporarily unavailable.",
      part: createLazyPart<PublicMediaEntry>(() =>
        publicPartPath("games", scope),
      ),
      undated: createUndatedPart<PublicMediaEntry>("games"),
    },
    {
      id: "manga",
      label: "Manga",
      context: "A record of manga and light novels read",
      note: "Volumes: progress counts volumes read.",
      empty: "No manga records yet.",
      unavailable: "Manga list is temporarily unavailable.",
      part: createLazyPart<PublicMediaEntry>(() =>
        publicPartPath("manga", scope),
      ),
      undated: createUndatedPart<PublicMediaEntry>("manga"),
    },
  ] as const;
  const archiveSectionsAll = [
    { id: "run", label: "Run", context: "" },
    { id: "books", label: "Books", context: "A record of books and reading" },
    ...mediaSections,
  ] as const;
  type ArchiveTab = (typeof archiveSectionsAll)[number]["id"];
  const mediaTabIds: string[] = mediaSections.map((section) => section.id);
  // A media family with no record anywhere the index reports has no tab: its
  // panel could only ever be empty and its part never read. An undated record
  // counts: a family whose whole archive is undated (every game, on the live
  // site) still has records and still keeps its tab.
  const mediaFamilies = $derived(familiesWithRecords(meta));
  const archiveSections = $derived(
    archiveSectionsAll.filter(
      (section) =>
        !mediaTabIds.includes(section.id) || mediaFamilies.has(section.id),
    ),
  );
  const archiveTabIds = $derived(archiveSections.map((section) => section.id));

  const activeDays = $derived(activeDaysFromActivities(activities));
  const latestDay = $derived(
    activities[0]?.started_at.slice(0, 10) ??
      new Date().toISOString().slice(0, 10),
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
  let archiveTab = $state<ArchiveTab>("run");
  const activeMedia = $derived(
    mediaSections.find((section) => section.id === archiveTab),
  );
  // A family that leaves the index must not keep the selected tab: the tablist
  // would render no selected tab and the panel nothing.
  $effect(() => {
    if (!archiveTabIds.includes(archiveTab)) archiveTab = "run";
  });
  $effect(() => {
    activeMedia?.part.ensure();
  });
  function navigateArchiveTabs(event: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    archiveTab = nextTabId(archiveTabIds, archiveTab, event.key) ?? archiveTab;
    const tabs = (event.currentTarget as HTMLElement).parentElement;
    tabs
      ?.querySelector<HTMLButtonElement>(`#archive-tab-${archiveTab}`)
      ?.focus();
  }
  let sportFilter = $state<string | null>(null);
  let cityFilter = $state<string | null>(null);
  let selectedActivityId = $state<string | null>(
    browser
      ? new URLSearchParams(window.location.search).get("activity")
      : null,
  );
  const activityQuery = $derived(page.url.search);
  const selectedActivity = $derived(
    Array.isArray(activities)
      ? activities.find((activity) => activity.id === selectedActivityId)
      : undefined,
  );
  // Details are fetched per activity on selection instead of shipping every
  // activity's route and samplings up front.
  let selectedActivityDetail = $state<ActivityDetailData | undefined>();
  // Issue #116 review fix: list absence alone is not proof of not-found.
  // The notice is only confirmed by an actual 404 detail response for the
  // currently selected id; pending or failing reads keep the archive
  // fallback without a not-found claim, and the state is reset per selection
  // so a stale 404 can never carry into a new id.
  let confirmedMissingActivityId = $state<string | null>(null);
  $effect(() => {
    const id = selectedActivityId;
    selectedActivityDetail = undefined;
    confirmedMissingActivityId = null;
    if (!id) return;
    let cancelled = false;
    void fetch(`/public/v1/activities/${encodeURIComponent(id)}`)
      .then((res) => {
        if (cancelled) return undefined;
        if (res.status === 404) confirmedMissingActivityId = id;
        return res.ok ? (res.json() as Promise<ActivityDetailData>) : undefined;
      })
      .then((detail) => {
        if (!cancelled) selectedActivityDetail = detail;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const activityId = new URLSearchParams(
      activityQuery || window.location.search,
    ).get("activity");
    if (activityId !== selectedActivityId) selectedActivityId = activityId;
  });

  function activityHref(id: string): string {
    const url = new URL(page.url.href);
    url.searchParams.set("activity", id);
    return `${url.pathname}${url.search}`;
  }

  function toggleSport(sport: string) {
    sportFilter = sportFilter === sport ? null : sport;
    cityFilter = null;
    visibleCount = batchSize;
  }

  function toggleCity(city: string) {
    cityFilter = cityFilter === city ? null : city;
  }

  // How many public records each family holds with no usable date. A family
  // the index does not report holds none, so absence reads as zero rather than
  // as an unknown that must be requested to find out.
  function undatedCount(family: string): number {
    const counts = meta.undated as Record<string, number> | undefined;
    const count = counts?.[family];
    return typeof count === "number" && count > 0 ? count : 0;
  }

  // The index's public record count for one media family in the selected year,
  // known before that year's part is fetched.
  function mediaYearCount(family: string): number {
    const entry = meta.years?.find((year) => String(year.year) === scope);
    const count = (entry as Record<string, unknown> | undefined)?.[family];
    return typeof count === "number" ? count : 0;
  }

  // A year with no record in a family would leave its panel empty above a
  // closed group, so the group starts open in exactly that case.
  function undatedStartsOpen(family: string): boolean {
    return undatedCount(family) > 0 && mediaYearCount(family) === 0;
  }

  function openUndated(event: Event, part: { ensure: () => void }) {
    if ((event.currentTarget as HTMLDetailsElement).open) part.ensure();
  }

  $effect(() => {
    const section = activeMedia;
    if (!section || !undatedStartsOpen(section.id)) return;
    section.undated.ensure();
  });

  $effect(() => {
    if (undatedStartsOpen("books")) booksUndated.ensure();
  });

  // --- Summary ---
  const selectedYearTotals = $derived(
    summarizePublicActivities(
      filterByYearAndSport(activities, selectedYear, sportFilter),
    ),
  );
  const distanceSub = $derived.by(() => {
    const { distance_known_count, distance_unknown_count } = selectedYearTotals;
    if (distance_unknown_count === 0) return undefined;
    if (distance_known_count === 0)
      return `Distance unavailable for ${distance_unknown_count} ${distance_unknown_count === 1 ? "activity" : "activities"}`;
    return `Known distance for ${distance_known_count} of ${selectedYearTotals.activity_count} activities; ${distance_unknown_count} unavailable`;
  });
  const summaryContext = $derived(
    `${selectedYear || "No records"} · ${sportFilter ? formatSport(sportFilter) : "All sports"}`,
  );
  const distanceValue = $derived(
    selectedYearTotals.distance_unknown_count > 0 &&
      selectedYearTotals.distance_known_count === 0
      ? "—"
      : formatDistance(selectedYearTotals.distance_m),
  );
  const selectedYearRunningCount = $derived(
    activities.filter(
      (activity) =>
        activity.started_at.slice(0, 4) === selectedYear &&
        activity.sport_type.toLowerCase().includes("run"),
    ).length,
  );

  const monthlyAll = $derived(
    monthlyBuckets(filterByYearAndSport(activities, null, sportFilter)),
  );

  const monthSlots = $derived.by(() => {
    if (!selectedYear) return [];
    const byKey = new Map(monthlyAll.map((b) => [b.key, b]));
    return MONTH_LABELS.map((label, idx) => {
      const key = `${selectedYear}-${String(idx + 1).padStart(2, "0")}`;
      return { label, key, bucket: byKey.get(key) };
    });
  });

  const monthMetric = $derived(
    monthSlots.some((slot) => (slot.bucket?.distance_unknown_count ?? 0) > 0) ||
      !monthSlots.some((slot) => (slot.bucket?.distance_known_count ?? 0) > 0)
      ? "activity_count"
      : "distance_m",
  );

  const sportBuckets = $derived(
    buildPublicSportBuckets(
      filterByYearAndSport(activities, selectedYear, null),
    ),
  );

  const sportMax = $derived(
    Math.max(1, ...sportBuckets.map((s) => s.activity_count)),
  );

  // --- Routes & cities ---
  const selectedYearRoutes = $derived(
    selectedYear && routes?.features
      ? routes.features.filter((f) => f.properties.year === selectedYear)
      : (routes?.features ?? []),
  );
  const filteredRoutes = $derived(
    sportFilter && selectedYearRoutes
      ? selectedYearRoutes.filter(
          (f) => f.properties.sport_type === sportFilter,
        )
      : (selectedYearRoutes ?? []),
  );
  const cityGroups = $derived(cityGroupsForRoutes(filteredRoutes));
  const maxRunCount = $derived(
    Math.max(1, ...cityGroups.map((g) => g.runCount)),
  );
  const hasPendingLocations = $derived(
    cityGroups.some((g) => g.status === "pending"),
  );
  const mappedRoutes = $derived(
    cityFilter && filteredRoutes
      ? filteredRoutes.filter(
          (f) => (f.properties.city || "Unknown") === cityFilter,
        )
      : (filteredRoutes ?? []),
  );

  // --- Activities table ---
  const filteredActivities = $derived(
    filterByYearAndSport(activities, selectedYear, sportFilter),
  );

  let sorting = $state<PublicSortEntry[]>([{ id: "started_at", desc: true }]);
  const batchSize = 50;
  let visibleCount = $state(batchSize);

  // Preserve the former TanStack v8 toggle defaults, including Shift state.
  // The existing row ordering below deliberately uses only the leading key.
  function toggleSort(id: PublicSortKey, event: MouseEvent) {
    const current = sorting.find((sort) => sort.id === id);
    const firstDesc = typeof filteredActivities[0]?.[id] !== "string";
    const remove = current && current.desc !== firstDesc;
    const next = {
      id,
      desc: remove ? false : current ? !current.desc : firstDesc,
    };
    if (event.shiftKey && sorting.length) {
      sorting = remove
        ? sorting.filter((sort) => sort.id !== id)
        : current
          ? sorting.map((sort) => (sort.id === id ? next : sort))
          : [...sorting, next];
    } else {
      sorting = remove && sorting.at(-1)?.id === id ? [] : [next];
    }
  }

  const sortedActivities = $derived(
    sortPublicActivities(filteredActivities, sorting),
  );
  const visibleActivities = $derived(sortedActivities.slice(0, visibleCount));
  const hasMoreActivities = $derived(visibleCount < sortedActivities.length);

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

  let routesSectionEl = $state<HTMLElement>();
  let routesRequested = false;
  let _routesPromise: Promise<RouteFeatureCollection> | null = null;

  function ensureRoutesLoaded() {
    if (routesRequested) return;
    routesRequested = true;
    if (!_routesPromise) {
      _routesPromise = fetch(publicPartPath("routes", scope)).then(
        (r) => r.json() as Promise<RouteFeatureCollection>,
      );
    }
    _routesPromise
      .then((r) => {
        routes = r;
        routesLoading = false;
      })
      .catch(() => {
        routesLoading = false;
      });
  }

  $effect(() => {
    if (selectedActivityId) {
      ensureRoutesLoaded();
    }
  });

  $effect(() => {
    const el = routesSectionEl;
    if (!el || !browser) return;
    if (typeof IntersectionObserver === "undefined") {
      ensureRoutesLoaded();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          ensureRoutesLoaded();
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  $effect(() => {
    const el = booksSectionEl;
    if (!el || !browser) return;
    if (typeof IntersectionObserver === "undefined") {
      books.ensure();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          books.ensure();
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  // The selector offers the calendar years the archive holds. The undated
  // bucket is not one: undated records have no year to be listed under, so each
  // media panel reaches its own from a group inside that panel.
  const scopeOptions = $derived(
    years.map((year) => ({ value: year, label: String(year) })),
  );

  function selectScope(next: string) {
    if (next === scope) return;
    scope = next;
    selectedYear = next;
    sportFilter = null;
    cityFilter = null;
    visibleCount = batchSize;
    selectedActivityId = null;
    books.reload();
    for (const section of mediaSections)
      if (archiveTabIds.includes(section.id)) section.part.reload();
    routesRequested = false;
    _routesPromise = null;
    routes = { type: "FeatureCollection", features: [] };
    routesLoading = true;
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
        books.reload();
        for (const section of mediaSections)
          if (archiveTabIds.includes(section.id)) section.part.reload();
        routesRequested = false;
        _routesPromise = null;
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
    ensureRoutesLoaded();
    window.addEventListener("scroll", loadMoreNearBottom, { passive: true });
    return () => window.removeEventListener("scroll", loadMoreNearBottom);
  });
</script>

<svelte:head>
  <title>{site.name} · public archive</title>
</svelte:head>

{#if loading}
  <div class="content public-loading">
    <div class="public-loading-box">
      <BrandMark size={36} />
      <p role="status">Loading public activity data…</p>
    </div>
  </div>
{:else if loadError}
  <div class="content">
    <h1>Public activity data unavailable</h1>
    <RetryNotice
      message={loadError}
      retryLabel="Try again"
      onRetry={() => void loadData()}
    />
  </div>
{:else}
  {#if selectedActivity}
    <header class="hero tile">
      <div class="hero-topline">
        <a
          class="brand"
          href={page.url.pathname === "/showcase" ? "/showcase" : "/"}
          aria-label={`${site.name} home`}
        >
          <BrandMark size={22} />
          <span class="brand-title">{site.name}</span>
        </a>
      </div>
      <h1>The shape of the miles.</h1>
      <p class="hero-summary">
        A public field guide to the routes and rhythms made visible.
      </p>
      <div class="hero-meta" aria-label="Archive metadata">
        <span>Live</span>
        <span>Updated {formatDateOnly(meta.generated_at)}</span>
        <span>iroha v{site.version}</span>
      </div>
    </header>
  {:else}
    <RouteHeader
      title={site.name}
      context={archiveTab === "run"
        ? `Observed year: ${selectedYear || "No records"} · ${sportFilter ? formatSport(sportFilter) : "All sports"}`
        : (archiveSections.find((section) => section.id === archiveTab)
            ?.context ?? "")}
    >
      {#snippet titleSnippet()}
        <div class="brand-lockup">
          <a
            class="brand"
            href={page.url.pathname === "/showcase" ? "/showcase" : "/"}
            aria-label={`${site.name} home`}
          >
            <BrandMark size={22} />
          </a>
          <h1 class="brand-title">{site.name}</h1>
        </div>
      {/snippet}
      {#if scopeOptions.length > 0}
        <label class="scope-select">
          <span>Year</span>
          <select
            value={scope}
            aria-label="Archive year"
            onchange={(event) => selectScope(event.currentTarget.value)}
          >
            {#each scopeOptions as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </select>
        </label>
      {/if}
      {#snippet actions()}
        <div class="public-actions">
          <div class="hero-meta" aria-label="Archive metadata">
            <span>Live</span><span>
              Updated {formatDateOnly(meta.generated_at)}
            </span><span>iroha v{site.version}</span>
          </div>
        </div>
      {/snippet}
    </RouteHeader>
  {/if}

  {#snippet selectedRecord(activity: Activity)}
    <a href={page.url.pathname}>← Back to archive</a>
    <h2>{displayActivityTitle(activity)}</h2>
    <p>
      Distance: {formatDistance(activity.distance_m)} · Duration:
      {formatDuration(activity.duration_s)}
    </p>
  {/snippet}

  {#if selectedActivity}
    {#await import("$lib/components/ActivityDetailView.svelte")}
      <section class="tile" aria-busy="true">
        {@render selectedRecord(selectedActivity)}
        <p role="status">Loading activity details…</p>
      </section>
    {:then { default: DetailView }}
      <DetailView
        activity={selectedActivity}
        detail={selectedActivityDetail}
        {routes}
        backHref={page.url.pathname}
      />
    {:catch}
      <section class="tile" aria-busy="false">
        {@render selectedRecord(selectedActivity)}
        <p role="alert">
          Activity detail view unavailable. Record summary remains.
        </p>
        <button type="button" onclick={() => window.location.reload()}>
          Reload page
        </button>
      </section>
    {/await}
  {:else}
    {#if selectedActivityId && !selectedActivity && confirmedMissingActivityId === selectedActivityId}
      <section
        class="tile notice-tile"
        role="status"
        aria-label="Activity not found"
      >
        <p>
          This activity is not in the public archive. Showing the full archive
          instead.
        </p>
        <a href={page.url.pathname}>View the full archive</a>
      </section>
    {/if}
    <div class="archive-tabs" role="tablist" aria-label="Archive sections">
      {#each archiveSections as { id: tab, label } (tab)}
        <button
          type="button"
          role="tab"
          id={`archive-tab-${tab}`}
          aria-selected={archiveTab === tab}
          aria-controls={`archive-panel-${tab}`}
          tabindex={archiveTab === tab ? 0 : -1}
          onclick={() => (archiveTab = tab)}
          onkeydown={navigateArchiveTabs}
        >
          {label}
        </button>
      {/each}
    </div>
    {#if archiveTab === "run"}
      <div
        class="dashboard"
        role="tabpanel"
        id="archive-panel-run"
        aria-labelledby="archive-tab-run"
        tabindex="0"
      >
        <div class="stat-grid">
          <div class="stat-tile-wrap" style="--accent: #00e5bf;">
            <StatTile
              label="Distance"
              value={distanceValue}
              sub={distanceSub}
              context={summaryContext}
            />
          </div>
          <div class="stat-tile-wrap" style="--accent: #f59e0b;">
            <StatTile
              label="Activities"
              context={summaryContext}
              value={formatMetricValue(
                selectedYearTotals.activity_count,
                "count",
              )}
            />
          </div>
          <div class="stat-tile-wrap" style="--accent: #38bdf8;">
            <StatTile
              label="Running count"
              value={formatMetricValue(selectedYearRunningCount, "count")}
              context={selectedYear
                ? `${selectedYear} · All running records`
                : "No records"}
            />
          </div>
          <div class="stat-tile-wrap" style="--accent: #f43f5e;">
            <StatTile
              label="Moving time"
              context={summaryContext}
              sub={populationCaption(
                selectedYearTotals.moving_time_known_count,
                selectedYearTotals.activity_count,
                "Moving time",
              )}
              value={formatHumanDuration(selectedYearTotals.moving_time_s)}
            />
          </div>
          <div class="stat-tile-wrap" style="--accent: #a78bfa;">
            <StatTile
              label="Elapsed time"
              context={summaryContext}
              sub={populationCaption(
                selectedYearTotals.duration_known_count,
                selectedYearTotals.activity_count,
                "Elapsed time",
              )}
              value={formatHumanDuration(selectedYearTotals.duration_s)}
            />
          </div>
        </div>

        <ActivityHeatmap
          days={activeDays}
          endDay={latestDay}
          embedded={false}
        />

        {#if years.length > 0 && selectedYear}
          <div class="analytics-grid">
            <PanelFrame label="Cumulative distance">
              <YearProgressChart
                embedded
                byMonth={monthlyAll}
                year={selectedYear}
                sportName={sportFilter ? formatSport(sportFilter) : undefined}
              />
            </PanelFrame>
            <PanelFrame label="Monthly observations">
              <MonthlyBarChart
                embedded
                points={monthSlots.map((slot) => ({
                  label: slot.label,
                  value: slot.bucket?.[monthMetric] ?? 0,
                }))}
                metric={monthMetric}
                year={selectedYear}
              />
            </PanelFrame>
          </div>
        {/if}

        {#if sportBuckets.length > 0}
          <PanelFrame label="Activities by sport">
            <section class="by-sport">
              <div class="section-kicker eyebrow">
                {selectedYear} by sport
              </div>
              {#each sportBuckets as sport (sport.key)}
                <button
                  type="button"
                  class="sport-row"
                  class:active={sportFilter === sport.key}
                  onclick={() => toggleSport(sport.key)}
                >
                  <SportBadge sport={sport.key} />
                  <span class="bar">
                    <i
                      style={`width: ${Math.max(2, (sport.activity_count / sportMax) * 100)}%; background: ${sportColor(sport.key)}`}
                    ></i>
                  </span>
                  <span class="count">{sport.activity_count}×</span>
                </button>
              {/each}
              {#if sportFilter}
                <button
                  type="button"
                  class="clear-filter"
                  onclick={() => toggleSport(sportFilter!)}
                >
                  Clear sport filter ({formatSport(sportFilter)})
                </button>
              {/if}
            </section>
          </PanelFrame>
        {/if}

        <PublicRoutesSection
          bind:sectionEl={routesSectionEl}
          {routesLoading}
          {filteredRoutes}
          {mappedRoutes}
          {cityGroups}
          {maxRunCount}
          {hasPendingLocations}
          {selectedYear}
          {sportFilter}
          {cityFilter}
          onToggleCity={toggleCity}
          onClearCity={() => (cityFilter = null)}
        />

        <PublicActivityTable
          filteredCount={filteredActivities.length}
          totalSortedCount={sortedActivities.length}
          {visibleActivities}
          {sorting}
          {sportFilter}
          hasMore={hasMoreActivities}
          {activityHref}
          onToggleSort={toggleSort}
          onLoadMore={loadMore}
        />
      </div>
    {:else if archiveTab === "books"}
      <div
        class="dashboard"
        role="tabpanel"
        id="archive-panel-books"
        aria-labelledby="archive-tab-books"
        tabindex="0"
      >
        <section class="section-heading" bind:this={booksSectionEl}>
          <h2>Reading</h2>
        </section>

        <!-- A year change refetches quietly: replacing the panel would throw
             away the reader's own window on the trend chart. -->
        {#if books.loading && books.items.length === 0}
          <p class="muted">Loading reading list…</p>
        {:else if books.unavailable}
          <p class="muted">Reading list is temporarily unavailable.</p>
        {:else if books.items.length === 0}
          <p class="muted">No reading records yet.</p>
        {:else}
          <PublicReading
            books={books.items}
            years={meta.years ?? []}
            selected={scope}
            onSelect={selectScope}
            undatedCount={undatedCount("books")}
            undatedStartsOpen={undatedStartsOpen("books")}
            undatedBooks={booksUndated.rows}
            undatedLoading={booksUndated.loading}
            undatedFailed={booksUndated.failed}
            onRequestUndated={() => booksUndated.ensure()}
          />
        {/if}
      </div>
    {:else if activeMedia}
      <div
        class="dashboard"
        role="tabpanel"
        id={`archive-panel-${activeMedia.id}`}
        aria-labelledby={`archive-tab-${activeMedia.id}`}
        tabindex="0"
      >
        <section class="section-heading">
          <h2>{activeMedia.label}</h2>
          {#if "note" in activeMedia}<p class="muted">
              {activeMedia.note}
            </p>{/if}
        </section>

        {#if activeMedia.part.loading}
          <p class="muted">Loading {activeMedia.label.toLowerCase()} list…</p>
        {:else if activeMedia.part.unavailable}
          <p class="muted">{activeMedia.unavailable}</p>
        {:else if activeMedia.part.items.length === 0}
          <p class="muted">
            {undatedCount(activeMedia.id) > 0
              ? `No ${activeMedia.label.toLowerCase()} records in ${scope}.`
              : activeMedia.empty}
          </p>
        {:else}
          <PublicMediaList
            label={`${activeMedia.label} list`}
            rows={toMediaRows(activeMedia.part.items)}
          />
        {/if}

        <!-- Undated records are not a year, so they are not an option in the
             Year control: each panel reaches its own from here. -->
        {#if undatedCount(activeMedia.id) > 0}
          <details
            class="undated-group"
            open={undatedStartsOpen(activeMedia.id)}
            ontoggle={(event) => openUndated(event, activeMedia.undated)}
          >
            <summary>
              Date unavailable ({undatedCount(activeMedia.id)})
            </summary>
            {#if activeMedia.undated.loading}
              <p class="muted">
                Loading {activeMedia.label.toLowerCase()} records with no date…
              </p>
            {:else if activeMedia.undated.failed}
              <p class="muted">{activeMedia.unavailable}</p>
            {:else if activeMedia.undated.rows.length === 0}
              <p class="muted">
                No {activeMedia.label.toLowerCase()} records with no date.
              </p>
            {:else}
              <PublicMediaList
                label={`${activeMedia.label} list, date unavailable`}
                rows={toMediaRows(activeMedia.undated.rows)}
              />
            {/if}
          </details>
        {/if}
      </div>
    {/if}
  {/if}
{/if}

<style>
  .archive-tabs {
    display: flex;
    gap: 1.5rem;
    border-bottom: 1px solid var(--border);
    margin-bottom: 1.5rem;
  }
  .archive-tabs button {
    padding: 0.75rem 0.25rem;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font: inherit;
  }
  .archive-tabs button[aria-selected="true"] {
    border-bottom-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .archive-tabs button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .public-loading {
    display: grid;
    place-items: center;
    min-height: 55vh;
  }
  .public-loading-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.25rem;
    color: var(--text-muted);
    font-size: 0.95rem;
    font-weight: 500;
  }
  .public-loading-box p {
    margin: 0;
  }
  .notice-tile {
    margin-bottom: 1.25rem;
  }
  .notice-tile a {
    color: var(--accent);
  }
  .hero {
    position: relative;
    overflow: hidden;
    padding: 2.25rem 1.75rem;
    margin-bottom: 1.25rem;
    background:
      radial-gradient(
        ellipse 70% 60% at 85% 15%,
        color-mix(in srgb, var(--accent) 14%, transparent),
        transparent 70%
      ),
      radial-gradient(
        ellipse 50% 50% at 15% 85%,
        color-mix(in srgb, #38bdf8 10%, transparent),
        transparent 70%
      ),
      var(--tile-surface);
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
  }
  .brand :global(.brand-mark) {
    flex: none;
    border-radius: 6px;
  }
  .brand:hover .brand-title {
    color: var(--accent);
  }
  .brand:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .hero-topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.4rem;
  }
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .hero h1 {
    margin: 0;
    font-size: clamp(var(--type-title), 5vw, var(--type-display));
    letter-spacing: -0.03em;
    font-weight: 800;
    background: linear-gradient(135deg, var(--text) 40%, var(--accent) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .hero-summary {
    max-width: 34rem;
    margin: 0.7rem 0 1.15rem;
    color: var(--text-muted);
    font-size: var(--type-body);
    line-height: 1.5;
  }
  .scope-select {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--text-muted);
    font-size: var(--type-caption);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .scope-select select {
    font: inherit;
    letter-spacing: normal;
    text-transform: none;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm, 0.4rem);
    padding: 0.3rem 0.5rem;
  }
  .hero-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 1rem;
    color: var(--text-muted);
    font-size: var(--type-caption);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .hero-meta span + span {
    padding-left: 1rem;
    border-left: 1px solid var(--border);
  }
  @media (max-width: 640px) {
    .hero-meta span + span {
      padding-left: 0;
      border-left: 0;
    }
  }
  .stat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.75rem;
    margin-bottom: 1.25rem;
  }
  .stat-tile-wrap {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .stat-tile-wrap :global(.stat-tile) {
    height: 100%;
    border-color: color-mix(in srgb, var(--accent) 30%, var(--border));
    transition:
      transform 0.15s ease,
      box-shadow 0.15s ease;
  }
  .stat-tile-wrap :global(.stat-tile:hover) {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px -3px
      color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .brand-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    color: var(--text);
    overflow-wrap: anywhere;
    transition: color 0.15s ease;
  }
  .public-actions {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.35rem;
  }
  .public-actions .hero-meta {
    letter-spacing: normal;
    text-transform: none;
  }
  .public-actions .hero-meta span + span {
    padding-left: 0;
    border-left: 0;
  }
  @media (max-width: 640px) {
    .public-actions {
      align-items: flex-start;
    }
  }
  .dashboard {
    display: grid;
    gap: 1rem;
  }
  .analytics-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  .by-sport {
    min-width: 0;
  }
  .eyebrow,
  .section-kicker {
    margin-bottom: 0.65rem;
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .sport-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.45rem 0.6rem;
    border-radius: 8px;
    border: none;
    background: none;
    cursor: pointer;
    transition: background 0.15s ease;
  }
  .sport-row:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--surface-2));
  }
  .sport-row .bar {
    flex: 1;
    height: 0.6rem;
    overflow: hidden;
    border-radius: 999px;
    background: var(--surface-2);
  }
  .sport-row .bar i {
    display: block;
    height: 100%;
    border-radius: 999px;
    box-shadow: 0 0 10px currentColor;
  }
  .sport-row .count {
    min-width: 3rem;
    text-align: right;
    color: var(--text-muted);
    font-size: var(--type-label);
  }
  .sport-row.active .count {
    color: var(--accent);
    font-weight: 700;
  }
  .clear-filter {
    margin-top: 0.4rem;
    border: none;
    background: none;
    color: var(--accent);
    font-size: var(--type-label);
    cursor: pointer;
    text-decoration: underline;
  }
  .section-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    margin: 1.5rem 0 0.75rem;
  }
  .section-heading h2 {
    margin: 0;
    font-size: var(--type-title);
    letter-spacing: -0.02em;
  }
  .undated-group {
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
    margin-top: 0.75rem;
  }
  .undated-group > summary {
    width: fit-content;
    cursor: pointer;
    color: var(--text-muted);
    font-size: var(--type-label);
  }
  .undated-group > summary:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  @media (max-width: 768px) {
    .stat-grid {
      grid-template-columns: 1fr;
    }
    .analytics-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
