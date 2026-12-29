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
    longValues = false,
  }: {
    /** The row's figures, in reading order. */
    figures: StatFigureData[];
    /** The row's accessible name. */
    ariaLabel: string;
    /** Columns at the archive width; the row folds to two at the phone width. */
    columns?: number;
    /** The row's values run long (durations, ranges): the figures take the
        smaller serif pair the five-column row needs, so every value fits
        its ruled column on one line at both widths. */
    longValues?: boolean;
  } = $props();

  // A row of five (the run tab's figures, values like "1 h 02 min") fits a
  // smaller serif than the media tabs' four columns of short counts, whose
  // figures keep `StatFigure`'s own display token. The column count is the
  // width signal the caller already gives the row, so the token adapts the
  // figure to the column it lands in; the phone fold passes the narrow one.
  // A caller whose four columns carry long values (`longValues`) needs the
  // same pair — Night's "Deep 2:00:00" ran 286px inside a 262px column at
  // the display size and overflowed the folded row at the phone width.
  const rowStyle = $derived(
    columns >= 5 || longValues
      ? `--stat-columns: ${columns}; --stat-figure-size: var(--almanac-type-headline); --stat-figure-size-narrow: var(--almanac-type-subhead)`
      : `--stat-columns: ${columns}`,
  );
</script>

<section class="stat-row" style={rowStyle} aria-label={ariaLabel}>
  {#each figures as figure, index (figure.key)}
    <StatFigure
      opensRow={index % columns === 0}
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
