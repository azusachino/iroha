<script lang="ts">
  import { tick } from "svelte";
  import type { ActivityThemeProps } from "../../view-contracts/activity-view";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand from "../../components/FocalBand.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import RouteHeader from "../../components/RouteHeader.svelte";
  import ActivityMetricChart from "../components/ActivityMetricChart.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import ActivitiesRecords from "./ActivitiesRecords.svelte";
  import {
    activitiesView,
    formatSeriesPeriod,
  } from "./activities-view";
  import { formatDistance, formatDuration } from "../../format/format";
  import { sportLabel } from "../../domain/sport";

  let {
    activities,
    displaySummary,
    summaryLoading,
    summaryError,
    summaryDistanceUnknownCount,
    boundsError,
    boundsLoading,
    onRetryBounds,
    summaryScope,
    recordsScope,
    recordsReady,
    onRetrySummary,
    onRetryRecords,
    onRetrySeries,
    sportType,
    sportOptions,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMoreError = null,
    onSportType,
    onLoadMore,
    onOpenDetail,
    activitySeries = null,
    activityDurationSeries = null,
    activitySeriesLoading = false,
    activitySeriesError = null,
    activitySeriesScope = "",
    children,
    theme,
  }: ActivityThemeProps = $props();

  let root = $state<HTMLElement>();
  let summaryPanel = $state<HTMLElement>();
  let seriesPanel = $state<HTMLElement>();

  const view = $derived(
    activitiesView({
      activitySeries,
      activityDurationSeries,
      activitySeriesError,
      displaySummary,
      summaryScope,
      summaryDistanceUnknownCount,
      sportOptions,
      sportType,
    }),
  );

  async function handleRetrySeries(): Promise<void> {
    await onRetrySeries();
    await tick();
    if (document.activeElement === document.body && seriesPanel?.isConnected) {
      const region = seriesPanel.querySelector<HTMLElement>("section");
      if (region) {
        region.tabIndex = -1;
        region.focus({ preventScroll: true });
      }
    }
  }
</script>

<section
  class="grapher-activities"
  aria-label="Motion"
  tabindex="-1"
  bind:this={root}
>
  <RouteHeader
    title="Motion"
    context="Movement sessions and activity routes"
  />

  {#if boundsError}
    <RetryNotice
      message={`Could not load the available date range: ${boundsError}. Your selected period is unchanged.`}
      onRetry={onRetryBounds}
      retryLabel="Retry activity date range"
      focusTarget={root?.querySelector<HTMLElement>(
        '[aria-label="Filter by year"]',
      ) ?? undefined}
    />
  {:else if boundsLoading}
    <p class="status-note" role="status">
      Loading the available activity date range…
    </p>
  {/if}

  <section
    class="summary-region"
    aria-label="Activity summary read state"
    tabindex="-1"
    bind:this={summaryPanel}
  >
    {#if summaryError}
      <RetryNotice
        message={`Could not load activity summary: ${summaryError}`}
        onRetry={onRetrySummary}
        retryLabel="Retry activity summary"
        focusTarget={summaryPanel}
      />
    {:else if summaryLoading}
      <p class="status-note" role="status">
        {displaySummary
          ? "Updating activity summary…"
          : "Loading activity summary…"}
      </p>
    {/if}

    <FocalBand
      heading="Motion summary"
      controls={children}
      primary={view.primaryMetric}
      secondary={view.secondaryItems}
      empty={view.emptyNote}
    />
  </section>

  <div class="filters" aria-label="Activity filters">
    <label>
      <span>Sport</span>
      <select
        value={sportType}
        onchange={(event) =>
          onSportType((event.currentTarget as HTMLSelectElement).value)}
      >
        <option value="">All sports</option>
        {#each sportOptions as sport}
          <option value={sport}>{sportLabel(sport)}</option>
        {/each}
      </select>
    </label>
  </div>

  <div class="series-region" bind:this={seriesPanel}>
    {#if view.useShortMovementSummary}
      <PanelFrame title="Movement over time">
        {#snippet meta()}
          <span>
            {view.observedMovementRows.length} / {view.expectedMovementPeriods}
            periods observed
          </span>
        {/snippet}

        {#if activitySeriesLoading}
          <p class="status-note" role="status">Updating movement series…</p>
        {/if}

        <EmptyNote text={view.shortMovementSummary} />

        {#if view.observedMovementRows.length > 0}
          <MetricTable
            ariaLabel="Exact movement series"
            scrollLabel="Exact movement series scroll area"
            caption="Exact movement series"
            minWidth="36rem"
            nowrap
            numericAlign
            dense
          >
            <thead>
              <tr>
                <th>Period</th>
                <th>Distance</th>
                <th>Duration</th>
                <th>Observed days</th>
              </tr>
            </thead>
            <tbody>
              {#each view.movementRows as row (row.period)}
                <tr>
                  <td>{formatSeriesPeriod(row.period)}</td>
                  <td>{formatDistance(row.distance_m)}</td>
                  <td>{formatDuration(row.duration_s)}</td>
                  <td>{row.observedDays || "—"}</td>
                </tr>
              {/each}
            </tbody>
          </MetricTable>
        {/if}
      </PanelFrame>
    {:else}
      <ActivityMetricChart
        series={activitySeries}
        durationSeries={activityDurationSeries}
        loading={activitySeriesLoading}
        error={activitySeriesError}
        scope={activitySeriesScope}
        onRetry={handleRetrySeries}
        {theme}
      />
    {/if}
  </div>

  <ActivitiesRecords
    {activities}
    {recordsScope}
    {recordsReady}
    {loading}
    {error}
    {hasMore}
    {loadingMore}
    {loadMoreError}
    {onLoadMore}
    {onRetryRecords}
    {onOpenDetail}
  />
</section>

<style>
  .grapher-activities {
    display: grid;
    gap: var(--gap-section);
    min-width: 0;
  }

  .grapher-activities > *,
  .summary-region > * {
    min-width: 0;
  }

  .summary-region {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }

  .status-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-label);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--border);
  }

  .filters label {
    display: grid;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .filters select {
    min-width: 9rem;
    min-height: var(--control-height);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    padding: var(--space-1) var(--space-3);
    font-size: var(--type-label);
  }

  .filters select:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }
</style>
