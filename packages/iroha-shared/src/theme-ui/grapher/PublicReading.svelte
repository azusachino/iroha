<script lang="ts">
  // The archive owns the calendar scope: the reading panel renders the year it
  // was given and asks for another one instead of filtering a multi-year list.
  // Undated books are not a year either, so they arrive as their own group: the
  // archive counts them from the index and fetches them when the group opens.
  // The selection state, the trend window and the quiet undated fetch live in
  // the shared reading state (components/public-reading-state.svelte.ts), so
  // Almanac's books composition runs the same behaviour behind its own look.
  import PanelFrame from "../../components/PanelFrame.svelte";
  import type { PublicReadingPanelProps } from "../components/public-reading";
  import { createPublicReadingState } from "../components/public-reading-state.svelte";
  import PublicReadingTrend from "./PublicReadingTrend.svelte";
  import PublicReadingYear from "./PublicReadingYear.svelte";

  let props: PublicReadingPanelProps = $props();

  const reading = createPublicReadingState(() => props);
</script>

<PanelFrame label="Reading list">
  <header class="reading-header">
    <div>
      <p class="eyebrow">THE READING ARCHIVE</p>
      <h3>A life in books<span>.</span></h3>
      <p class="intro">
        A record of the books I've finished, one year at a time.
      </p>
    </div>
    <div class="total">
      <strong>{props.books.length}</strong><span
        >books finished<br />{props.onSelect
          ? reading.selectedYear
          : "all time"}</span
      >
    </div>
  </header>

  <PublicReadingTrend
    yearly={reading.yearly}
    trend={reading.trend}
    trendRange={reading.trendRange}
    selectedYear={reading.selectedYear}
    decades={reading.decades}
    onChooseYear={reading.chooseYear}
    onChooseTrendRange={reading.chooseTrendRange}
  />

  <PublicReadingYear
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
</PanelFrame>

<style>
  .reading-header {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
    padding: 0.4rem 0 1.5rem;
    border-bottom: 1px solid var(--border);
  }
  .eyebrow {
    margin: 0 0 0.5rem;
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: clamp(1.7rem, 4vw, 2.7rem);
    line-height: 1.08;
    letter-spacing: -0.04em;
  }
  h3 span {
    color: var(--accent);
  }
  .intro {
    margin-top: 0.65rem;
    color: var(--text-muted);
    line-height: 1.5;
  }
  .total {
    display: flex;
    gap: 0.65rem;
    align-items: center;
    flex-shrink: 0;
  }
  .total strong {
    color: var(--accent);
    font-size: clamp(2.2rem, 5vw, 3.4rem);
    letter-spacing: -0.06em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .total span {
    color: var(--text-muted);
    font-size: 0.75rem;
    line-height: 1.35;
  }
  @media (max-width: 640px) {
    .reading-header {
      align-items: start;
      flex-direction: column;
    }
  }
</style>
