<script lang="ts">
  // Almanac's library: the cockpit's Media page as a broadsheet spread — a
  // small-caps kicker over the serif name, the family tabs as small-caps
  // entries, the filters as hairline controls, the summary as ruled figures,
  // the three charts on the paper, and the titles as a ruled grid of shared
  // MediaAssetCards. It implements the same MediaThemeProps view contract
  // as Grapher's Media composition — identical props, the same section
  // order, the same labels, statuses and empty/loading/error wording — and
  // reuses the shared derivations (components/media-summary.ts), the shared
  // bar chart, asset card and empty note; it derives nothing on its own.
  import type { MediaThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import {
    MEDIA_FAMILY_FILTERS,
    MEDIA_STATUS_OPTIONS,
    mediaEmptyStatusesNote,
    mediaSummaryFigures,
    type MediaSummaryInput,
  } from "../components/media-summary";
  import MediaBarChart from "../components/MediaBarChart.svelte";
  import MediaAssetCard from "../components/MediaAssetCard.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";
  import { RefreshCw } from "@lucide/svelte";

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

  const summaryInput = $derived<MediaSummaryInput>({
    aggregates,
    aggregatesReady,
    scores,
    currentCompletedCount,
    activeCount,
    activeScope,
    completedYear,
  });
  // The title count leads the row; the shared figures follow it.
  const figures = $derived([
    {
      key: "titles",
      label: "Library titles",
      value: aggregates?.totals.item_count != null
        ? String(aggregates.totals.item_count)
        : "—",
      sub: aggregatesReady
        ? completedYear
          ? `Scoped to ${completedYear}`
          : "All observed periods"
        : "Library totals unavailable",
    },
    ...mediaSummaryFigures(summaryInput).map((item) => ({
      key: item.label,
      label: item.label,
      value: item.value,
      sub: item.detail,
    })),
  ]);
  const emptyStatusesNote = $derived(mediaEmptyStatusesNote(summaryInput));
</script>

<section
  class="almanac-media"
  data-composition="almanac-media"
  data-theme={theme}
  aria-labelledby="almanac-media-title"
>
  <header class="media-head">
    <p class="kicker">Watch, reading, and game history</p>
    <h1 id="almanac-media-title">Library</h1>
  </header>
  <Rule variant="double" />

  <nav class="families" aria-label="Media family">
    {#each MEDIA_FAMILY_FILTERS as option (option.value)}
      <button
        type="button"
        class:active={family === option.value}
        aria-pressed={family === option.value}
        onclick={() => onFamily(option.value)}>{option.label}</button
      >
    {/each}
  </nav>
  <div class="filters">
    <label
      >Status<select
        value={status}
        onchange={(event) =>
          onStatus((event.currentTarget as HTMLSelectElement).value)}
        >{#each MEDIA_STATUS_OPTIONS as option (option.value
          )}<option value={option.value}>{option.label}</option>{/each}</select
      ></label
    >
    <label
      >Completed year<select
        value={completedYear}
        onchange={(event) =>
          onYear((event.currentTarget as HTMLSelectElement).value)}
        ><option value="">Lifetime</option
        >{#each yearOptions as option (option.year)}<option value={option.year}
          >{option.year}</option
        >{/each}</select
      ></label
    >
    {#if onRefresh}
      <button
        type="button"
        class="refresh-btn"
        aria-label="Refresh library"
        onclick={() => void onRefresh()}
        disabled={refreshing}
      >
        <RefreshCw size={13} class={refreshing ? "spin" : ""} />
      </button>
    {/if}
  </div>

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
    {#if aggregatesLoading}<p class="status-line" role="status">
        {aggregatesReady
          ? "Updating library totals…"
          : "Loading library totals…"}
      </p>{/if}
    {#if aggregatesScope}<p class="scope-line">Observed totals: {aggregatesScope}</p>{/if}
    <RuledSection label="Library summary">
      <StatRow {figures} ariaLabel="Library summary figures" columns={4} />
      {#if emptyStatusesNote}<p class="note">{emptyStatusesNote}</p>{/if}
    </RuledSection>
  </section>

  <div class="charts">
    <RuledSection label="Completions by year">
      {#if completions.length}<MediaBarChart
          title="Completions by year"
          labels={completions.map((bucket) => bucket.year)}
          values={completions.map((bucket) => bucket.count)}
          color="--accent"
        />{:else if aggregatesReady}<EmptyNote text="No completion records." />{:else}<EmptyNote
          text="Completion history unavailable."
        />{/if}
    </RuledSection>
    <RuledSection label="Score distribution">
      {#if scores.length}<MediaBarChart
          title="Score distribution"
          labels={scores.map((bucket) => bucket.score)}
          values={scores.map((bucket) => bucket.count)}
          color="--accent-2"
        />{:else if aggregatesReady}<EmptyNote text="No ratings recorded." />{:else}<EmptyNote
          text="Ratings unavailable."
        />{/if}
    </RuledSection>
    <RuledSection label="By kind">
      {#if typeFamilies.length}<MediaBarChart
          title="By kind"
          labels={typeFamilies.map((item) => item.type)}
          values={typeFamilies.map((item) => item.count)}
          color="--mark-teal"
          horizontal
        />{:else if aggregatesReady}<EmptyNote text="No kind breakdown." />{:else}<EmptyNote
          text="Kind breakdown unavailable."
        />{/if}
    </RuledSection>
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
    {#if recordsLoading}<p class="status-line" role="status">
        {recordsReady ? "Updating library records…" : "Loading library records…"}
      </p>{/if}
    {#if recordsScope}<p class="scope-line">Observed records: {recordsScope}</p>{/if}
    <header>
      <h2>{recordsReady ? items.length : "—"} visible titles</h2>
      <span>Chart values stay above the rows.</span>
    </header>
    {#if items.length}<div class="almanac-media-grid">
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
    {#if hasMore}<button class="load-more" type="button" disabled={loadingMore}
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
  .almanac-media {
    /* The composition paints the paper for everything inside it — the shared
       charts, asset cards and empty notes read the generic tokens, so they
       resolve to paper, hairlines and ink, flat, with no card shadow. Under
       Grapher this block never renders. */
    --surface: var(--almanac-paper);
    --surface-2: color-mix(
      in srgb,
      var(--almanac-rule-soft) 40%,
      var(--almanac-paper)
    );
    --surface-3: color-mix(
      in srgb,
      var(--almanac-rule-soft) 55%,
      var(--almanac-paper)
    );
    --border: var(--almanac-rule-soft);
    --text: var(--almanac-ink);
    --text-muted: var(--almanac-ink-muted);
    --bg: var(--almanac-paper);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-section, var(--space-4));
    min-width: 0;
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }
  .almanac-media > * {
    min-width: 0;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  .kicker {
    margin-bottom: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }
  h1 {
    font-size: var(--almanac-type-display);
    font-weight: 700;
    line-height: 1.15;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }
  /* The family tabs: small-caps entries, the active one in the accent. */
  .families {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    border-block-end: 1px solid var(--almanac-rule);
  }
  .families button {
    padding: var(--space-2) 0;
    border: 0;
    background: none;
    cursor: pointer;
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--almanac-ink-muted);
  }
  .families button.active,
  .families button:hover {
    color: var(--almanac-accent);
    font-weight: 700;
  }
  .families button:focus-visible,
  .filters button:focus-visible,
  .load-more:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  /* The filters: hairline controls under small-caps labels. */
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .filters label {
    display: grid;
    gap: 0.3rem;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: 0.64rem;
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }
  .filters select {
    min-width: 9rem;
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    border-radius: 0;
    font: inherit;
    font-size: 0.75rem;
  }
  .refresh-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.1rem;
    height: 2.1rem;
    padding: 0;
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 50%;
    background: none;
    color: var(--almanac-ink-muted);
    cursor: pointer;
  }
  .refresh-btn:hover {
    color: var(--almanac-accent);
    border-color: var(--almanac-accent);
  }
  .refresh-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  :global(.refresh-btn .spin) {
    animation: almanac-media-spin 0.8s linear infinite;
  }
  @keyframes almanac-media-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
  .status-line {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .scope-line {
    margin: var(--space-1) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .note {
    margin: var(--space-2) 0 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .charts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
  }
  .charts > :global(.ruled-section:last-child) {
    grid-column: 1 / -1;
  }
  .records header {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    align-items: end;
  }
  h2 {
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
    color: var(--almanac-ink);
  }
  .records header > span {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .almanac-media-grid {
    display: grid;
    grid-template-columns: repeat(
      auto-fill,
      minmax(9.5rem, minmax(0, 1fr))
    );
    gap: var(--space-3);
    margin-top: var(--space-3);
    min-width: 0;
  }
  .load-more {
    width: 100%;
    margin-top: var(--space-3);
    padding: 0.45rem 0.7rem;
    border: 1px solid var(--almanac-rule-soft);
    background: none;
    color: var(--almanac-ink-muted);
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
  }
  .load-more:hover {
    border-color: var(--almanac-accent);
    color: var(--almanac-accent);
  }
  footer {
    border-top: 1px solid var(--almanac-rule-soft);
    padding-top: 0.7rem;
    font-family: var(--font-sans);
    font-size: 0.68rem;
    color: var(--almanac-ink-muted);
  }
  @media (max-width: 768px) {
    .charts {
      grid-template-columns: 1fr;
    }
    .charts > :global(.ruled-section:last-child) {
      grid-column: auto;
    }
  }
</style>
