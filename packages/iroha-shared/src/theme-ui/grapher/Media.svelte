<script lang="ts">
  import type { MediaThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand, {
    type FocalSecondaryItem,
  } from "../../components/FocalBand.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import MediaBarChart from "../components/MediaBarChart.svelte";
  import MediaAssetCard from "../components/MediaAssetCard.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import MediaHeader from "./MediaHeader.svelte";

  let {
    items,
    aggregates,
    aggregatesLoading,
    aggregatesReady,
    aggregatesError,
    aggregatesScope,
    recordsLoading,
    recordsReady,
    recordsError,
    recordsScope,
    onRetryAggregates,
    onRetryRecords,
    onRefresh,
    refreshing = false,
    family,
    status,
    completedYear,
    yearOptions,
    typeFamilies,
    completions,
    scores,
    currentCompletedCount,
    activeCount,
    activeScope,
    theme,
    onFamily,
    onStatus,
    onYear,
    onLoadMore,
    hasMore,
    loadingMore,
    loadMoreError = null,
  }: MediaThemeProps = $props();

  let totalsPanel = $state<HTMLElement>();
  let recordsPanel = $state<HTMLElement>();

  const secondaryItems = $derived.by<FocalSecondaryItem[]>(() => {
    const list: FocalSecondaryItem[] = [];
    if (aggregatesReady && currentCompletedCount != null && currentCompletedCount > 0) {
      list.push({
        label: "Completed",
        value: String(currentCompletedCount),
      });
    }
    if (activeCount != null && activeCount > 0) {
      list.push({
        label: "In progress",
        value: String(activeCount),
        detail: activeScope ? `Observed facet: ${activeScope}` : undefined,
      });
    }
    if (aggregatesReady && aggregates && scores.length > 0) {
      list.push({
        label: "Average score",
        value: aggregates.totals.average_rating.toFixed(1),
      });
    }
    if (aggregatesReady && aggregates && aggregates.totals.this_year_completed > 0) {
      list.push({
        label: "This year",
        value: String(aggregates.totals.this_year_completed),
      });
    }
    return list.slice(0, 3);
  });

  const emptyStatusesNote = $derived.by(() => {
    if (!aggregatesReady) {
      return "Status counts unavailable until library totals load.";
    }
    const missing: string[] = [];
    if (currentCompletedCount == null || currentCompletedCount === 0) {
      missing.push("no completions");
    }
    if (!aggregates || aggregates.totals.this_year_completed === 0) {
      missing.push("none completed this year");
    }
    if (activeCount === 0) {
      missing.push("none in progress");
    }
    if (!scores.length) {
      missing.push("no ratings recorded");
    }
    return missing.length ? `Empty statuses: ${missing.join(" · ")}` : undefined;
  });
</script>

<section class="grapher-media" aria-labelledby="grapher-media-title">
  <MediaHeader
    {family}
    {status}
    {completedYear}
    {yearOptions}
    {refreshing}
    {onFamily}
    {onStatus}
    {onYear}
    {onRefresh}
  />

  <section
    aria-label="Library totals read state"
    tabindex="-1"
    bind:this={totalsPanel}
  >
    {#if aggregatesError}<RetryNotice
        message={`Could not load library totals: ${aggregatesError}`}
        retryLabel="Retry library totals"
        onRetry={onRetryAggregates}
        focusTarget={totalsPanel}
      />{/if}
    {#if aggregatesLoading}<p role="status">
        {aggregatesReady
          ? "Updating library totals…"
          : "Loading library totals…"}
      </p>{/if}
    {#if aggregatesScope}<p class="scope-statement">Observed totals: {aggregatesScope}</p>{/if}
    <FocalBand
      heading="Library summary"
      secondary={secondaryItems}
      empty={emptyStatusesNote}
    >
      {#snippet primary()}
        <div class="focal-primary-label">Library titles</div>
        <div class="focal-primary-metric">
          <span class="focal-primary-value media-count"
            >{aggregates?.totals.item_count ?? "—"}</span
          >
          <span class="focal-primary-unit">titles</span>
        </div>
        <p class="focal-primary-detail">
          {aggregatesReady
            ? completedYear
              ? `Scoped to ${completedYear}`
              : "All observed periods"
            : "Library totals unavailable"}
        </p>
      {/snippet}
    </FocalBand>
  </section>
  <div class="chart-grid" aria-label="Library charts">
    <PanelFrame title="Completions by year">
      {#if completions.length}<MediaBarChart
          title="Completions by year"
          labels={completions.map((bucket) => bucket.year)}
          values={completions.map((bucket) => bucket.count)}
          color="--accent"
        />{:else if aggregatesReady}<EmptyNote text="No completion records." />{:else}<EmptyNote text="Completion history unavailable." />{/if}
    </PanelFrame>
    <PanelFrame title="Score distribution">
      {#if scores.length}<MediaBarChart
          title="Score distribution"
          labels={scores.map((bucket) => bucket.score)}
          values={scores.map((bucket) => bucket.count)}
          color="--accent-2"
        />{:else if aggregatesReady}<EmptyNote text="No ratings recorded." />{:else}<EmptyNote text="Ratings unavailable." />{/if}
    </PanelFrame>
    <div class="kind-panel">
      <PanelFrame title="By kind">
        {#if typeFamilies.length}<MediaBarChart
            title="By kind"
            labels={typeFamilies.map((item) => item.type)}
            values={typeFamilies.map((item) => item.count)}
            color="--mark-teal"
            horizontal
          />{:else if aggregatesReady}<EmptyNote text="No kind breakdown." />{:else}<EmptyNote text="Kind breakdown unavailable." />{/if}
      </PanelFrame>
    </div>
  </div>
  <section
    class="records"
    aria-label="Library records read state"
    tabindex="-1"
    bind:this={recordsPanel}
  >
    {#if recordsError}<RetryNotice
        message={`Could not load library records: ${recordsError}`}
        retryLabel="Retry library records"
        onRetry={onRetryRecords}
        focusTarget={recordsPanel}
      />{/if}
    {#if recordsLoading}<p role="status">
        {recordsReady
          ? "Updating library records…"
          : "Loading library records…"}
      </p>{/if}
    {#if recordsScope}<p>Observed records: {recordsScope}</p>{/if}
    <header>
      <h2>{recordsReady ? items.length : "—"} visible titles</h2>
      <span>Chart values stay above the rows.</span>
    </header>
    {#if items.length}<div class="record-grid">
        {#each items as item (item.id)}
          <MediaAssetCard {item} {theme} />
        {/each}
      </div>{:else if recordsReady && !recordsLoading && !recordsError}<EmptyNote
        text="No titles match this selection."
      />{/if}
    {#if loadMoreError}
      <RetryNotice
        message={`Could not load the next library page: ${loadMoreError}. Observed titles and cursor are retained.`}
        retryLabel="Retry more titles"
        onRetry={onLoadMore}
        focusTarget={recordsPanel}
      />
    {/if}
    {#if hasMore}<button
        class="load-more"
        type="button"
        disabled={loadingMore}
        onclick={onLoadMore}>{loadingMore ? "Loading…" : "Load more"}</button
      >{/if}
  </section>
  <footer>
    {aggregatesReady ? completions.length : "—"} completion periods · {aggregatesReady
      ? scores.length
      : "—"} score buckets · source: imported provider records
  </footer>
</section>

<style>
  .grapher-media {
    display: grid;
    gap: 1.25rem;
    font-family: var(--font-sans);
    min-width: 0;
  }
  .grapher-media > * {
    min-width: 0;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-family: var(--font-sans);
    font-size: 1.1rem;
    letter-spacing: -0.04em;
  }
  .scope-statement {
    margin-bottom: var(--space-2);
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .focal-primary-label {
    color: var(--text-muted);
    font-size: var(--type-label);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .focal-primary-metric {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
  }
  .focal-primary-value {
    color: var(--text);
    font-size: var(--type-hero);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  .focal-primary-unit {
    color: var(--text-muted);
    font-size: var(--type-title-small);
    font-weight: 600;
  }
  .focal-primary-detail {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-label);
    line-height: 1.4;
  }
  button {
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.45rem 0.7rem;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .chart-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  .records {
    border: 1px solid var(--border);
    border-radius: var(--radius, 14px);
    background: var(--tile-surface, var(--surface));
    box-shadow: var(--tile-shadow);
    padding: 1rem;
  }
  .kind-panel {
    grid-column: 1 / -1;
  }
  .records header > span,
  footer {
    color: var(--text-muted);
    font-size: 0.68rem;
  }
  .records header {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
  }
  .record-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 1rem;
    margin-top: 0.75rem;
  }
  .load-more {
    width: 100%;
  }
  footer {
    border-top: 1px solid var(--border);
    padding-top: 0.7rem;
  }
  @media (max-width: 768px) {
    .chart-grid,
    .record-grid {
      grid-template-columns: 1fr;
    }
    .kind-panel {
      grid-column: auto;
    }
  }
</style>
