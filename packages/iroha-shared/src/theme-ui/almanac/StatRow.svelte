<script module lang="ts">
  // The data one figure in the row carries; `key` identifies the figure for
  // keyed each blocks, the rest is what `StatFigure` renders.
  export interface StatFigureData {
    key: string;
    label: string;
    value: string;
    sub?: string;
    context?: string;
  }
</script>

<script lang="ts">
  // The Almanac stat row: a ruled grid of large serif figures with
  // small-caps keys (the prototype's `.tiles`). Extracted from the media
  // charts' stat row (slice 52) so the run tab's five figures read exactly
  // like the media tabs' four: one definition of the figure
  // (`StatFigure.svelte`) and one of the row's ruled columns.
  import StatFigure from "./StatFigure.svelte";

  let {
    figures,
    ariaLabel,
    columns = 4,
  }: {
    /** The row's figures, in reading order. */
    figures: StatFigureData[];
    /** The row's accessible name. */
    ariaLabel: string;
    /** Columns at the archive width; the row folds to two at the phone width. */
    columns?: number;
  } = $props();
</script>

<section class="stat-row" style="--stat-columns: {columns}" aria-label={ariaLabel}>
  {#each figures as figure (figure.key)}
    <StatFigure
      label={figure.label}
      value={figure.value}
      sub={figure.sub}
      context={figure.context}
    />
  {/each}
</section>

<style>
  .stat-row {
    display: grid;
    grid-template-columns: repeat(var(--stat-columns, 4), minmax(0, 1fr));
  }
  @media (max-width: 640px) {
    .stat-row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      row-gap: var(--space-2);
    }
  }
</style>
