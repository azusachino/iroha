<script lang="ts">
  import { sportColor } from "@iroha/shared/domain/sport";
  import ActivityHeatmap from "@iroha/shared/theme-ui/components/ActivityHeatmap.svelte";
  import MonthlyBarChart from "@iroha/shared/components/MonthlyBarChart.svelte";
  import YearProgressChart from "@iroha/shared/components/YearProgressChart.svelte";
  import SportBadge from "@iroha/shared/components/SportBadge.svelte";
  import {
    effectivePublicLanguage,
    getPublicRunComposition,
  } from "@iroha/shared/theme-ui/public-registry";
  import {
    formatHumanDuration,
    formatMetricValue,
    formatSport,
  } from "$lib/format";
  import { populationCaption } from "$lib/public/showcase-helpers";
  import PublicRoutesSection from "$lib/components/PublicRoutesSection.svelte";
  import PublicActivityTable from "$lib/components/PublicActivityTable.svelte";
  import type { ShowcaseState } from "$lib/public/showcase-state.svelte";

  let { state }: { state: ShowcaseState } = $props();

  // The language picks the tab's wrappers once at mount — the figure behind
  // each stat and the section behind each chart panel — by the same rule the
  // shell, frame and other panels use: nothing on the public path changes
  // html[data-language], so the tab never flashes a second language. The
  // data wiring and the markup below stay shared; only these swap.
  const Run = getPublicRunComposition(effectivePublicLanguage());
  const StatTile = Run.statFigure;
  const StatRow = Run.statRow;
  const PanelFrame = Run.section;
  // Almanac's composition carries the whole-row stat row; its presence
  // marks the language, whose ruled sections label each panel themselves —
  // the charts and sections below drop their own headings and cards there
  // and keep them under Grapher.
  const isAlmanac = StatRow !== undefined;

  // The ruled sections' labels carry the year, so one heading per panel
  // follows a year switch; Grapher's PanelFrame renders no heading, so its
  // labels stay the bare names they have always been.
  const cumulativeLabel = $derived(
    isAlmanac
      ? `Cumulative distance — ${state.selectedYear}`
      : "Cumulative distance",
  );
  const monthlyLabel = $derived(
    isAlmanac
      ? `Monthly observations — ${state.selectedYear}`
      : "Monthly observations",
  );
  const sportLabel = $derived(
    isAlmanac
      ? `Activities by sport — ${state.selectedYear}`
      : "Activities by sport",
  );

  // The routes and table wiring is shared; only the wrapper around each
  // differs by language, so the props derive once and both branches spread
  // them — the branches cannot drift apart.
  const routeProps = $derived({
    routesLoading: state.routesLoading,
    filteredRoutes: state.routeReadings.filteredRoutes,
    mappedRoutes: state.routeReadings.mappedRoutes,
    cityGroups: state.routeReadings.cityGroups,
    maxRunCount: state.routeReadings.maxRunCount,
    hasPendingLocations: state.routeReadings.hasPendingLocations,
    selectedYear: state.selectedYear,
    sportFilter: state.sportFilter,
    cityFilter: state.cityFilter,
    onToggleCity: (city: string) => state.toggleCity(city),
    onClearCity: () => state.clearCity(),
  });
  const tableProps = $derived({
    filteredCount: state.filteredActivities.length,
    totalSortedCount: state.sortedActivities.length,
    visibleActivities: state.visibleActivities,
    sorting: state.sorting,
    sportFilter: state.sportFilter,
    hasMore: state.hasMoreActivities,
    activityHref: state.activityHref,
    onToggleSort: state.toggleSort,
    onLoadMore: state.loadMore,
  });

  // The five figures, in the order the tiles render them: one derivation
  // feeds both languages' stat rows, so the figures can never disagree with
  // the tiles they replace. `accent` is Grapher's per-tile hue; Almanac's
  // ruled row reads none of it.
  type RunStatFigure = {
    key: string;
    label: string;
    accent: string;
    value: string;
    sub?: string;
    context?: string;
  };
  const statFigures: RunStatFigure[] = $derived([
    {
      key: "distance",
      label: "Distance",
      accent: "#00e5bf",
      value: state.distanceValue,
      sub: state.distanceSub,
      context: state.summaryContext,
    },
    {
      key: "activities",
      label: "Activities",
      accent: "#f59e0b",
      value: formatMetricValue(
        state.selectedYearTotals.activity_count,
        "count",
      ),
      context: state.summaryContext,
    },
    {
      key: "running",
      label: "Running count",
      accent: "#38bdf8",
      value: formatMetricValue(state.selectedYearRunningCount, "count"),
      context: state.selectedYear
        ? `${state.selectedYear} · All running records`
        : "No records",
    },
    {
      key: "moving",
      label: "Moving time",
      accent: "#f43f5e",
      sub: populationCaption(
        state.selectedYearTotals.moving_time_known_count,
        state.selectedYearTotals.activity_count,
        "Moving time",
      ),
      context: state.summaryContext,
      value: formatHumanDuration(state.selectedYearTotals.moving_time_s),
    },
    {
      key: "elapsed",
      label: "Elapsed time",
      accent: "#a78bfa",
      sub: populationCaption(
        state.selectedYearTotals.duration_known_count,
        state.selectedYearTotals.activity_count,
        "Elapsed time",
      ),
      context: state.summaryContext,
      value: formatHumanDuration(state.selectedYearTotals.duration_s),
    },
  ]);
</script>

<div
  class="dashboard"
  role="tabpanel"
  id="archive-panel-run"
  aria-labelledby="archive-tab-run"
  tabindex="0"
>
  {#if StatRow}
    <!-- Almanac: the whole row is the language's ruled stat row. -->
    <StatRow figures={statFigures} ariaLabel="Running in numbers" columns={5} />
  {:else}
    <!-- Grapher keeps its tiled stat grid in the panel itself. -->
    <div class="stat-grid">
      {#each statFigures as figure (figure.key)}
        <div class="stat-tile-wrap" style={`--accent: ${figure.accent}`}>
          <StatTile
            label={figure.label}
            value={figure.value}
            sub={figure.sub}
            context={figure.context}
          />
        </div>
      {/each}
    </div>
  {/if}

  {#if StatRow}
    <!-- Almanac: the heatmap sits in the ruled section that labels it, so
         its own card and heading drop away (embedded). -->
    <PanelFrame label="Activity history">
      <ActivityHeatmap
        days={state.activeDays}
        endDay={state.latestDay}
        embedded
      />
    </PanelFrame>
  {:else}
    <!-- Grapher keeps the heatmap's own bordered card and heading. -->
    <ActivityHeatmap
      days={state.activeDays}
      endDay={state.latestDay}
      embedded={false}
    />
  {/if}

  {#if state.years.length > 0 && state.selectedYear}
    <div class="analytics-grid">
      <PanelFrame label={cumulativeLabel}>
        <YearProgressChart
          embedded
          heading={!isAlmanac}
          byMonth={state.monthlyAll}
          year={state.selectedYear}
          sportName={state.sportFilter
            ? formatSport(state.sportFilter)
            : undefined}
        />
      </PanelFrame>
      <PanelFrame label={monthlyLabel}>
        <MonthlyBarChart
          embedded
          heading={!isAlmanac}
          points={state.monthSlots.map((slot) => ({
            label: slot.label,
            value: slot.bucket?.[state.monthMetric] ?? 0,
          }))}
          metric={state.monthMetric}
          year={state.selectedYear}
        />
      </PanelFrame>
    </div>
  {/if}

  {#if state.sportBuckets.length > 0}
    <PanelFrame label={sportLabel}>
      <section class="by-sport">
        {#if !isAlmanac}
          <!-- Grapher's only visible title; Almanac's ruled label names
               the panel, so the kicker would double it there. -->
          <div class="section-kicker eyebrow">
            {state.selectedYear} by sport
          </div>
        {/if}
        {#each state.sportBuckets as sport (sport.key)}
          <button
            type="button"
            class="sport-row"
            class:active={state.sportFilter === sport.key}
            onclick={() => state.toggleSport(sport.key)}
          >
            <SportBadge sport={sport.key} />
            <span class="bar">
              <i
                style={`width: ${Math.max(2, (sport.activity_count / state.sportMax) * 100)}%; background: ${sportColor(sport.key)}`}
              ></i>
            </span>
            <span class="count">{sport.activity_count}×</span>
          </button>
        {/each}
        {#if state.sportFilter}
          <button
            type="button"
            class="clear-filter"
            onclick={() => state.toggleSport(state.sportFilter!)}
          >
            Clear sport filter ({formatSport(state.sportFilter)})
          </button>
        {/if}
      </section>
    </PanelFrame>
  {/if}

  {#if StatRow}
    <!-- Almanac: the routes section drops its own heading and Grapher's
         bordered PanelFrames; the ruled section labels the panel. -->
    <PanelFrame label="Routes & cities">
      <PublicRoutesSection
        {...routeProps}
        embedded
        bind:sectionEl={state.routesSectionEl}
      />
    </PanelFrame>
  {:else}
    <PublicRoutesSection
      {...routeProps}
      bind:sectionEl={state.routesSectionEl}
    />
  {/if}

  {#if StatRow}
    <!-- Almanac: the table drops its own heading and Grapher's bordered
         PanelFrame; the ruled section labels the panel, and the records
         region keeps its keyboard semantics. -->
    <PanelFrame label="Activities">
      <PublicActivityTable {...tableProps} embedded />
    </PanelFrame>
  {:else}
    <PublicActivityTable {...tableProps} />
  {/if}
</div>

<style>
  .dashboard {
    display: grid;
    gap: 1rem;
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
  .sport-row .bar {
    flex: 1;
    height: 0.6rem;
    overflow: hidden;
    border-radius: 999px;
    background: var(--surface-2);
  }
  .sport-row:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--surface-2));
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
  @media (max-width: 768px) {
    .stat-grid {
      grid-template-columns: 1fr;
    }
    .analytics-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
