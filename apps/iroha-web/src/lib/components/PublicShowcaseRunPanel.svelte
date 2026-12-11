<script lang="ts">
  import { sportColor } from "@iroha/shared/domain/sport";
  import ActivityHeatmap from "@iroha/shared/theme-ui/components/ActivityHeatmap.svelte";
  import MonthlyBarChart from "@iroha/shared/components/MonthlyBarChart.svelte";
  import YearProgressChart from "@iroha/shared/components/YearProgressChart.svelte";
  import SportBadge from "@iroha/shared/components/SportBadge.svelte";
  import StatTile from "@iroha/shared/components/StatTile.svelte";
  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";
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
</script>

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
        value={state.distanceValue}
        sub={state.distanceSub}
        context={state.summaryContext}
      />
    </div>
    <div class="stat-tile-wrap" style="--accent: #f59e0b;">
      <StatTile
        label="Activities"
        context={state.summaryContext}
        value={formatMetricValue(
          state.selectedYearTotals.activity_count,
          "count",
        )}
      />
    </div>
    <div class="stat-tile-wrap" style="--accent: #38bdf8;">
      <StatTile
        label="Running count"
        value={formatMetricValue(state.selectedYearRunningCount, "count")}
        context={state.selectedYear
          ? `${state.selectedYear} · All running records`
          : "No records"}
      />
    </div>
    <div class="stat-tile-wrap" style="--accent: #f43f5e;">
      <StatTile
        label="Moving time"
        context={state.summaryContext}
        sub={populationCaption(
          state.selectedYearTotals.moving_time_known_count,
          state.selectedYearTotals.activity_count,
          "Moving time",
        )}
        value={formatHumanDuration(state.selectedYearTotals.moving_time_s)}
      />
    </div>
    <div class="stat-tile-wrap" style="--accent: #a78bfa;">
      <StatTile
        label="Elapsed time"
        context={state.summaryContext}
        sub={populationCaption(
          state.selectedYearTotals.duration_known_count,
          state.selectedYearTotals.activity_count,
          "Elapsed time",
        )}
        value={formatHumanDuration(state.selectedYearTotals.duration_s)}
      />
    </div>
  </div>

  <ActivityHeatmap
    days={state.activeDays}
    endDay={state.latestDay}
    embedded={false}
  />

  {#if state.years.length > 0 && state.selectedYear}
    <div class="analytics-grid">
      <PanelFrame label="Cumulative distance">
        <YearProgressChart
          embedded
          byMonth={state.monthlyAll}
          year={state.selectedYear}
          sportName={state.sportFilter
            ? formatSport(state.sportFilter)
            : undefined}
        />
      </PanelFrame>
      <PanelFrame label="Monthly observations">
        <MonthlyBarChart
          embedded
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
    <PanelFrame label="Activities by sport">
      <section class="by-sport">
        <div class="section-kicker eyebrow">
          {state.selectedYear} by sport
        </div>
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

  <PublicRoutesSection
    bind:sectionEl={state.routesSectionEl}
    routesLoading={state.routesLoading}
    filteredRoutes={state.routeReadings.filteredRoutes}
    mappedRoutes={state.routeReadings.mappedRoutes}
    cityGroups={state.routeReadings.cityGroups}
    maxRunCount={state.routeReadings.maxRunCount}
    hasPendingLocations={state.routeReadings.hasPendingLocations}
    selectedYear={state.selectedYear}
    sportFilter={state.sportFilter}
    cityFilter={state.cityFilter}
    onToggleCity={state.toggleCity}
    onClearCity={() => state.clearCity()}
  />

  <PublicActivityTable
    filteredCount={state.filteredActivities.length}
    totalSortedCount={state.sortedActivities.length}
    visibleActivities={state.visibleActivities}
    sorting={state.sorting}
    sportFilter={state.sportFilter}
    hasMore={state.hasMoreActivities}
    activityHref={state.activityHref}
    onToggleSort={state.toggleSort}
    onLoadMore={state.loadMore}
  />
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
