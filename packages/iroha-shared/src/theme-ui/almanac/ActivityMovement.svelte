<script lang="ts">
  // Almanac's movement section for the Motion page: the "Movement over
  // time" ruled section — coverage line, the shared BarChart lines with
  // their sport breakdown, and the exact movement series as a ruled table
  // that scrolls in its own region. It carries the same states and
  // accessible names as the movement rendering Grapher's page composes
  // (the short-scope summary, the series notices, the empty scope note)
  // and reads the same shared shapes (`activitiesView`, the
  // `activityMetricSeries` table rows); nothing here derives data.
  import type { MetricSeriesResponse } from "../../components/metric-series";
  import RetryNotice from "../components/RetryNotice.svelte";
  import BarChart from "../components/BarChart.svelte";
  import {
    activityMetricSeries,
    formatKm,
    formatTime,
    labelForPeriod,
  } from "../components/activity-metric-series";
  import {
    formatSeriesPeriod,
    type ActivitiesView,
  } from "../grapher/activities-view";
  import {
    formatDistance,
    formatDuration,
    formatSport,
  } from "../../format/format";
  import { sportColor } from "../../domain/sport";
  import { tick } from "svelte";
  import RuledSection from "./RuledSection.svelte";

  let {
    movement,
    activitySeries = null,
    activityDurationSeries = null,
    activitySeriesLoading = false,
    activitySeriesError = null,
    activitySeriesScope = "",
    onRetry,
  }: {
    /** The movement half of the page's one `activitiesView` model. */
    movement: Pick<
      ActivitiesView,
      | "movementRows"
      | "observedMovementRows"
      | "expectedMovementPeriods"
      | "useShortMovementSummary"
      | "shortMovementSummary"
    >;
    activitySeries?: MetricSeriesResponse | null;
    activityDurationSeries?: MetricSeriesResponse | null;
    activitySeriesLoading?: boolean;
    activitySeriesError?: string | null;
    activitySeriesScope?: string;
    onRetry: () => Promise<void>;
  } = $props();

  let seriesPanel = $state<HTMLElement>();
  let seriesTableRegion = $state<HTMLElement>();

  const metrics = $derived(
    activityMetricSeries(activitySeries, activityDurationSeries),
  );

  // The exact series rows, shaped once for the ruled table; each branch
  // states its rows the way its Grapher counterpart does (the short
  // summary in clock durations, the chart table in rounded durations).
  const seriesRows = $derived(
    movement.useShortMovementSummary
      ? movement.movementRows.map((row) => ({
          key: row.period,
          label: formatSeriesPeriod(row.period),
          distance: formatDistance(row.distance_m),
          duration: formatDuration(row.duration_s),
          observed: row.observedDays || "—",
        }))
      : metrics.tableRows.map((row) => ({
          key: row.period,
          label: labelForPeriod(row.period),
          distance: row.value == null ? "—" : formatKm(row.value),
          duration: row.duration == null ? "—" : formatTime(row.duration),
          observed: row.observedDays || "—",
        })),
  );

  const grain = $derived(activitySeries?.period.grain ?? "period");

  async function handleRetry(): Promise<void> {
    await onRetry();
    await tick();
    if (document.activeElement === document.body && seriesPanel?.isConnected) {
      const region = seriesPanel.querySelector<HTMLElement>("section");
      if (region) {
        region.tabIndex = -1;
        region.focus({ preventScroll: true });
      }
    }
  }

  function focusSeriesTable(): void {
    seriesTableRegion?.focus({ preventScroll: true });
  }
</script>

<div class="series-region" bind:this={seriesPanel}>
  <RuledSection label="Movement over time">
    {#if activitySeriesError}
      <RetryNotice
        message={`Could not load movement series: ${activitySeriesError}`}
        onRetry={handleRetry}
        retryLabel="Retry movement series"
        focusTarget={seriesPanel}
      />
    {/if}
    {#if activitySeriesLoading && activitySeries}
      <p class="status-note" role="status">Updating movement series…</p>
    {:else if activitySeriesLoading && !activitySeries}
      <p class="status-note" role="status">
        Building the canonical movement series…
      </p>
    {/if}

    {#if movement.useShortMovementSummary}
      <p class="coverage">
        {movement.observedMovementRows.length} /
        {movement.expectedMovementPeriods}
        periods observed
      </p>
      <p class="note">{movement.shortMovementSummary}</p>
    {:else if !activitySeries || metrics.periods.length === 0}
      {#if !activitySeriesError}
        <p class="status-note">
          No movement series is available for this scope.
        </p>
      {/if}
    {:else}
      <p class="coverage">
        {metrics.observedPeriodCount} / {metrics.expectedPeriodCount} periods observed
      </p>
      <p class="note">
        Server-aggregated distance, grouped by {grain}{activitySeriesScope
          ? ` · ${activitySeriesScope}`
          : ""}. Missing periods remain empty.
      </p>
      <div class="trend-chart">
        <p class="key">Distance</p>
        <BarChart
          categories={metrics.periods.map(labelForPeriod)}
          primary={{
            name: "Distance",
            values: metrics.totalDistance,
            color: "var(--accent)",
            formatter: formatKm,
          }}
          primaryType="line"
          height={300}
          showDataTable={false}
        />
      </div>
      {#if activityDurationSeries}
        <div class="trend-chart">
          <p class="key">Duration</p>
          <BarChart
            categories={metrics.periods.map(labelForPeriod)}
            primary={{
              name: "Duration",
              values: metrics.totalDuration,
              color: "var(--accent-2)",
              formatter: formatTime,
            }}
            primaryType="line"
            height={240}
            showDataTable={false}
          />
        </div>
      {/if}
      {#if metrics.sportBreakdown.length > 1}
        <div class="trend-chart">
          <p class="key">Distance by sport</p>
          <BarChart
            categories={metrics.sportBreakdown.map((item) =>
              formatSport(item.sport),
            )}
            primary={{
              name: "Distance",
              values: metrics.sportBreakdown.map((item) => item.total),
              colors: metrics.sportBreakdown.map((item) =>
                sportColor(item.sport),
              ),
              formatter: formatKm,
            }}
            orientation="horizontal"
            height={Math.max(220, metrics.sportBreakdown.length * 42)}
            showDataTable={false}
          />
        </div>
      {/if}
      <button class="scroll-hint" type="button" onclick={focusSeriesTable}>
        Focus movement series to scroll all columns
      </button>
    {/if}

    {#if seriesRows.length}
      <div
        class="table-wrap"
        role="region"
        tabindex="0"
        aria-label="Exact movement series scroll area"
        bind:this={seriesTableRegion}
      >
        <table aria-label="Exact movement series">
          <caption class="sr-only">Exact movement series</caption>
          <thead>
            <tr>
              <th scope="col">Period</th>
              <th scope="col">Distance</th>
              <th scope="col">Duration</th>
              <th scope="col">Observed days</th>
            </tr>
          </thead>
          <tbody>
            {#each seriesRows as row (row.key)}
              <tr>
                <th scope="row">{row.label}</th>
                <td>{row.distance}</td>
                <td>{row.duration}</td>
                <td>{row.observed}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </RuledSection>
</div>

<style>
  .series-region {
    min-width: 0;
    display: grid;
    gap: var(--space-3);
  }

  .series-region > * {
    min-width: 0;
  }

  .status-note,
  .note {
    margin: var(--space-2) 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .coverage {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  .key {
    margin: var(--space-3) 0 var(--space-1);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  .trend-chart {
    min-width: 0;
  }

  .scroll-hint {
    justify-self: start;
    min-height: var(--control-target-min);
    padding: var(--space-1) 0;
    border: 0;
    border-block-end: 1px solid var(--almanac-rule-soft);
    background: none;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    cursor: pointer;
  }

  .scroll-hint:hover {
    color: var(--almanac-accent);
    border-block-end-color: var(--almanac-accent);
  }

  .scroll-hint:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .table-wrap {
    overflow-x: auto;
    min-width: 0;
  }

  .table-wrap:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  table {
    /* The ruled table keeps its columns legible and scrolls inside its
       region at the phone width instead of squeezing or overflowing. */
    width: 100%;
    min-width: 36rem;
    border-collapse: collapse;
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }

  th,
  td {
    padding: var(--space-2) var(--space-3);
    border-block-end: 1px solid var(--almanac-rule-soft);
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  thead th {
    padding-block-start: var(--space-3);
    color: var(--almanac-ink-muted);
    font-weight: 400;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  tbody th {
    text-align: left;
    font-weight: 400;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
