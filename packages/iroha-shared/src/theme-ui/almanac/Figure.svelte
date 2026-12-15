<script lang="ts">
  // One ruled Almanac figure for the day in figures: a large serif number
  // with its goal beside it. The hairline progress rule was removed with the
  // 2026-12-15 amendment to ADR-0014 (D3 reversed): the ring gauge carries
  // the day's progress, so a figure states the record and no longer draws a
  // fill bar.
  let {
    label,
    value,
    goal,
  }: {
    /** The small-caps key naming the figure (Move, Exercise, Steps). */
    label: string;
    /** The large serif number. */
    value: string;
    /** The goal beside the number, e.g. "/ 600 kcal". */
    goal?: string;
  } = $props();
</script>

<div class="fig">
  <p class="fig-line">
    <span class="n">{value}</span>
    {#if goal}<span class="g">{goal}</span>{/if}
    <span class="l">{label}</span>
  </p>
</div>

<style>
  .fig {
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding: var(--space-2) 0 var(--space-3);
  }
  .fig-line {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
  }
  .n {
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-display);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }
  .g {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    white-space: nowrap;
  }
  .l {
    margin-inline-start: auto;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--almanac-ink);
    text-align: end;
  }
  @media (max-width: 768px) {
    .n {
      font-size: var(--almanac-type-headline);
    }
  }
</style>
