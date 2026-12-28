<script lang="ts">
  // Almanac's Motion page: the prototype's broadsheet applied to the
  // activity list — a masthead nameplate, the summary as a ruled row of
  // serif figures with the period and sport filters, then the movement
  // section (`ActivityMovement.svelte`) and the records
  // (`ActivitiesRecords.svelte`) as ruled sections on the paper. It
  // implements the same ActivityThemeProps contract as Grapher's
  // composition and reuses every shared piece — `activitiesView` (the
  // same view model Grapher's page reads), the period controls and the
  // almanac primitives — never re-deriving data or copying Grapher's
  // composition.
  import type { ActivityThemeProps } from "../../view-contracts/activity-view";
  import Masthead from "./Masthead.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow, { type StatFigureData } from "./StatRow.svelte";
  import ActivityMovement from "./ActivityMovement.svelte";
  import ActivitiesRecords from "./ActivitiesRecords.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import { activitiesView } from "../grapher/activities-view";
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

  // One canonical view model, shared with Grapher's page.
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

  // The summary as a ruled figure row: the primary metric first, then the
  // secondary readings, each with its scope or filter line.
  const figures = $derived<StatFigureData[]>([
    {
      key: "primary",
      label: view.primaryMetric.label,
      value: view.primaryMetric.value,
      context: view.primaryMetric.detail,
    },
    ...view.secondaryItems.map((item, index) => ({
      key: `secondary-${index}`,
      label: item.label,
      value: item.value,
      context: item.detail,
    })),
  ]);
</script>

<section
  class="almanac-activities"
  data-composition="almanac-activities"
  data-theme={theme}
  aria-label="Motion"
  tabindex="-1"
  bind:this={root}
>
  <Masthead
    kicker="The Iroha Daily"
    title="Motion"
    dateline="Movement sessions and activity routes"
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

    <RuledSection label="Motion summary">
      {#if children}<div class="motion-controls">{@render children()}</div>{/if}
      <StatRow {figures} ariaLabel="Motion figures" columns={figures.length} />
      {#if view.emptyNote}<p class="note">{view.emptyNote}</p>{/if}
    </RuledSection>
  </section>

  <div class="filters">
    <label class="sport-select">
      <span class="key">Sport</span>
      <select
        aria-label="Sport"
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

  <ActivityMovement
    movement={view}
    {activitySeries}
    {activityDurationSeries}
    {activitySeriesLoading}
    {activitySeriesError}
    {activitySeriesScope}
    onRetry={onRetrySeries}
  />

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
  .almanac-activities {
    display: grid;
    gap: var(--gap-section);
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }

  .almanac-activities > * {
    min-width: 0;
  }

  .summary-region {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }

  .summary-region > * {
    min-width: 0;
  }

  .status-note,
  .note {
    margin: var(--space-2) 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .key {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  /* The shared period controls keep their logic and names; on this page
     they dress onto the paper like the shell dresses the host markup. */
  .motion-controls :global(.period-toolbar) {
    border-color: var(--almanac-rule-soft);
    background: var(--almanac-paper);
    box-shadow: none;
  }

  .motion-controls :global(.select-control .select-label),
  .motion-controls :global(.period-refresh-btn) {
    color: var(--almanac-ink-muted);
  }

  .motion-controls :global(.select-control select),
  .motion-controls :global(.period-refresh-btn) {
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
  }

  .motion-controls :global(.period-refresh-btn:hover:not(:disabled)) {
    border-color: var(--almanac-accent);
    background: var(--almanac-paper);
    color: var(--almanac-accent);
  }

  .sport-select {
    display: grid;
    gap: var(--space-1);
    min-width: 9rem;
  }

  .sport-select select {
    min-height: var(--control-height);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-label);
  }

  .sport-select select:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
</style>
