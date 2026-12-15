<script lang="ts">
  // Almanac's reading composition: the trend of books finished by year and
  // the selected year's list, set in the broadsheet's tokens — a ruled stat
  // row, the trend chart under a small-caps ruled label, the year's books as
  // ruled rows by month with a portrait cover or a lettered paper block, and
  // a small-caps meta line. The selection state, the trend window and the
  // quiet undated fetch are Grapher's reading panel's own behaviour too, so
  // they live once in the shared reading state
  // (components/public-reading-state.svelte.ts) and this look only renders
  // it in its own markup and CSS.
  import type { PublicReadingPanelProps } from "../components/public-reading";
  import { createPublicReadingState } from "../components/public-reading-state.svelte";
  import PublicBooksTrend from "./PublicBooksTrend.svelte";
  import PublicBooksYear from "./PublicBooksYear.svelte";

  let props: PublicReadingPanelProps = $props();

  const reading = createPublicReadingState(() => props);
</script>

<section class="stat-row" aria-label="Reading in numbers">
  <p class="stat">
    <span class="stat-key">Finished</span>
    <span class="stat-value">{props.books.length}</span>
  </p>
  <p class="stat">
    <span class="stat-key">All years</span>
    <span class="stat-value"
      >{reading.yearly.reduce((sum, [, count]) => sum + count, 0)}</span
    >
  </p>
</section>

<PublicBooksTrend
  yearly={reading.yearly}
  trend={reading.trend}
  trendRange={reading.trendRange}
  selectedYear={reading.selectedYear}
  decades={reading.decades}
  onChooseYear={reading.chooseYear}
  onChooseTrendRange={reading.chooseTrendRange}
/>

<PublicBooksYear
  selectedYear={reading.selectedYear}
  visible={reading.visible}
  monthly={reading.monthly}
  maxMonth={reading.maxMonth}
  undatedCount={props.undatedCount}
  undatedStartsOpen={props.undatedStartsOpen}
  undatedBooks={props.undatedBooks}
  undatedLoading={props.undatedLoading}
  undatedFailed={props.undatedFailed}
  onRequestUndated={props.onRequestUndated}
/>

<style>
  /* The stat row: ruled columns, a small-caps key over a large serif figure
     (prototype's .tiles). The hairline dividers are the columns' own
     borders, so the row wraps at the phone width without a stray edge. */
  .stat-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stat {
    margin: 0;
    min-inline-size: 0;
    padding: var(--space-2) var(--space-4);
    border-inline-start: 1px solid var(--almanac-rule-soft);
  }
  .stat:first-child {
    border-inline-start: 0;
    padding-inline-start: 0;
  }
  .stat-key {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .stat-value {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-display);
    font-weight: 700;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }
  @media (max-width: 640px) {
    .stat {
      padding: var(--space-2) var(--space-3);
    }
    .stat-value {
      font-size: var(--almanac-type-headline);
    }
  }
</style>
