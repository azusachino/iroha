<script lang="ts">
  import type { DashboardThemeProps } from "../../view-contracts/dashboard-view";
  import ActivityHeatmap from "../components/ActivityHeatmap.svelte";
  import FocalBand from "../../components/FocalBand.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import RouteHeader from "../../components/RouteHeader.svelte";
  import BarChart from "../components/BarChart.svelte";
  import {
    formatDistance,
    formatHumanDuration,
    formatMetricValue,
  } from "../../format/format";
  import { formatMonth } from "../../format/month";
  import DashboardSportList from "./DashboardSportList.svelte";
  import DashboardRecentMovement from "./DashboardRecentMovement.svelte";
  import {
    DASHBOARD_PERIODS as periods,
    dashboardView,
    type DashboardPeriod,
  } from "./dashboard-view";

  let {
    summary,
    activeDays,
    heatmapEndDay,
    activities,
    routes,
    streak,
    loading,
    error,
    onRetry,
    onOpenActivity,
    onOpenSport,
    sleepMonths,
    sportsByMonth,
    sleepLoading,
    sleepError,
    mediaAggregates,
    mediaLoading,
    mediaError,
    theme,
    children,
  }: DashboardThemeProps = $props();

  let period = $state<DashboardPeriod>(12);

  const view = $derived(
    dashboardView({
      period,
      summary,
      activeDays,
      heatmapEndDay,
      streak,
      sleepMonths,
      sportsByMonth,
      sleepLoading,
      sleepError,
      mediaAggregates,
      mediaLoading,
      mediaError,
      routes,
    }),
  );
</script>

<section class="grapher-dashboard" data-theme={theme} aria-label="Overview">
  <RouteHeader title="Overview" context="Canonical movement, sleep, and library">
    {#snippet actions()}
      <a class="archive-link" href="/motion"
        >Open movement archive <span aria-hidden="true">→</span></a
      >
    {/snippet}
  </RouteHeader>

  {#if loading && !summary}
    <p class="status" role="status">Loading your long view…</p>
  {:else if error}
    <section class="status error" role="alert">
      <p>{error}</p>
      <button type="button" onclick={onRetry}>Retry overview</button>
    </section>
  {:else if !summary}
    <p class="status">No canonical overview is available yet.</p>
  {:else}
    {#if loading}
      <p class="updating" role="status">Updating overview…</p>
    {/if}

    <FocalBand
      heading={view.periodLabel}
      primary={{
        label: "Period distance",
        value: view.primaryDistanceValue,
        detail:
          view.periodActivityCount > 0
            ? `${formatMetricValue(view.periodActivityCount, "count")} ${view.periodActivityCount === 1 ? "activity" : "activities"} · ${formatHumanDuration(view.periodDurationS)}`
            : "No recorded movement in this window",
      }}
      secondary={view.secondaryItems}
      empty={view.emptyNotes.length
        ? view.emptyNotes.join(" · ")
        : undefined}
    >
      {#snippet controls()}
        <div
          class="period-control"
          role="group"
          aria-label="Distance chart range"
        >
          {#each periods as months (months)}
            <button
              type="button"
              aria-label={`${months}M: Last ${months} months`}
              aria-pressed={period === months}
              class:selected={period === months}
              onclick={() => (period = months)}>{months}M</button
            >
          {/each}
        </div>
      {/snippet}
    </FocalBand>

    <div class="heatmap-panel">
      <PanelFrame title="Activity calendar">
        {#snippet meta()}
          <span>{formatMetricValue(view.calendarActiveDayCount, "count")} active {view.calendarActiveDayCount === 1 ? "day" : "days"}</span>
        {/snippet}
        <ActivityHeatmap
          days={activeDays}
          endDay={heatmapEndDay}
          title="Activity calendar"
          embedded
        />
      </PanelFrame>
    </div>

    <div class="dashboard-grid">
      <div class="chart-panel">
        <PanelFrame title="Monthly distance">
          {#snippet meta()}
            {#if view.comparison && view.activeMonths.length >= 2}
              <span class="comparison">
                {view.comparison.difference > 0
                  ? "▲"
                  : view.comparison.difference < 0
                    ? "▼"
                    : "→"}
                {formatDistance(Math.abs(view.comparison.difference))}
                vs {formatMonth(view.comparison.previous.key)}
              </span>
            {/if}
          {/snippet}
          {#if view.activeMonths.length >= 2}
            <BarChart
              categories={view.monthly.map((bucket) => formatMonth(bucket.key))}
              primary={{
                name: "Distance",
                values: view.monthly.map((bucket) => bucket.distance_m / 1000),
                color: "var(--accent)",
                axis: { unit: "km" },
                formatter: (value) => formatDistance(value * 1000),
              }}
              primaryType="line"
              height={270}
            />
          {:else if view.activeMonths.length === 1}
            <p class="empty-note">
              Single active month: {formatMonth(
                view.activeMonths[0].key,
              )} with {formatDistance(view.activeMonths[0].distance_m)}.
            </p>
          {:else}
            <p class="empty-note">No recorded distance in this window.</p>
          {/if}
        </PanelFrame>
      </div>

      <div class="sport-panel">
        <PanelFrame title="By activity">
          {#snippet meta()}
            <a class="panel-link" href="/motion"
              >All records <span aria-hidden="true">→</span></a
            >
          {/snippet}
          <DashboardSportList sports={view.sports} {onOpenSport} />
        </PanelFrame>
      </div>

      <div class="table-panel">
        <PanelFrame title="Recent movement">
          {#snippet meta()}
            <a class="panel-link" href="/motion"
              >Browse archive <span aria-hidden="true">→</span></a
            >
          {/snippet}
          <DashboardRecentMovement {activities} {onOpenActivity} />
        </PanelFrame>
      </div>

      {#if routes && routes.features.length > 0}
        <div class="route-panel">
          <PanelFrame title="Route footprint">
            {#snippet meta()}
              <span>{routes.features.length} traces · all time</span>
            {/snippet}
            {@render children?.()}
          </PanelFrame>
        </div>
      {/if}
    </div>
  {/if}

  <footer>Source: canonical activity summary.</footer>
</section>

<style>
  .grapher-dashboard {
    display: grid;
    gap: 1.1rem;
    min-width: 0;
  }

  .grapher-dashboard > * {
    min-width: 0;
  }

  .grapher-dashboard :global(.focal-primary-value),
  .grapher-dashboard :global(.focal-secondary-item dd > span:first-child) {
    white-space: nowrap;
  }

  p {
    margin: 0;
  }

  .archive-link,
  .panel-link {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    width: fit-content;
    min-height: var(--control-target-min);
    padding: 0 0.15rem;
    font-size: var(--type-label);
    font-weight: 650;
  }

  .archive-link:focus-visible,
  .panel-link:focus-visible,
  .period-control button:focus-visible,
  .status button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }

  .dashboard-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: var(--gap-grid);
  }

  .dashboard-grid > * {
    min-width: 0;
  }

  @media (min-width: 1024px) {
    .dashboard-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .table-panel,
    .route-panel {
      grid-column: 1 / -1;
    }
  }

  .heatmap-panel {
    min-width: 0;
  }

  .empty-note,
  footer {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  .comparison {
    color: var(--accent);
    font-size: var(--type-label);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .period-control {
    display: inline-flex;
    gap: 0.1rem;
    padding: 0.18rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
  }

  .period-control button {
    min-width: 2.45rem;
    min-height: var(--control-target-min);
    padding: 0.25rem 0.45rem;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-weight: 700;
    cursor: pointer;
    transition:
      background-color var(--motion-micro),
      color var(--motion-micro),
      transform var(--motion-micro);
  }

  .period-control button:hover {
    background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
    color: var(--text);
  }

  .period-control button:active {
    transform: scale(0.96);
  }

  .period-control button.selected {
    background: var(--accent);
    color: var(--bg);
  }

  .route-panel :global(.map) {
    height: 20rem;
  }

  .status {
    display: grid;
    gap: 0.75rem;
    padding: 1.5rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text-muted);
  }

  .status button {
    width: fit-content;
    min-height: var(--control-target-min);
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: var(--type-caption);
    cursor: pointer;
  }

  .status.error {
    color: var(--danger);
  }

  .updating {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  footer {
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .period-control button {
      transition: none;
    }
  }

  @media (max-width: 640px) {
    .dashboard-grid {
      gap: 0.75rem;
    }

    .route-panel :global(.map) {
      height: 16rem;
    }
  }
</style>
