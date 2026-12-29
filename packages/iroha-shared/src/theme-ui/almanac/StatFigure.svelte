<script lang="ts">
  // One ruled Almanac figure: a small-caps key over a large serif tabular
  // value, separated from its neighbour by a soft hairline. Extracted from
  // the media charts' stat row (slice 52) so the run tab's figures and the
  // media tabs' counts share one definition; the row that lays the figures
  // out is `StatRow.svelte`.
  let {
    label,
    value,
    sub,
    context,
    opensRow = false,
  }: {
    /** The small-caps key above the figure. */
    label: string;
    /** The large serif figure. */
    value: string;
    /** An optional muted note under the figure (a population caption). */
    sub?: string;
    /** An optional muted scope line under the figure. */
    context?: string;
    /** The figure starts a row at the archive width, so it sits flush with
        the page edge and draws no divider. */
    opensRow?: boolean;
  } = $props();

  // Lora's tabular figures monospace the word space too, so a value like
  // "12.50 km" or "1 h 02 min" would spread number and unit 0.60em apart.
  // Split the figure into digit runs and the rest: only the digit runs
  // render tabular, so figures still line up digit for digit while the
  // spaces and unit words render at the font's normal widths.
  const DIGIT_RUN = /[0-9]+(?:[.,][0-9]+)*/g;
  function figureSegments(text: string): { part: string; tabular: boolean }[] {
    const segments: { part: string; tabular: boolean }[] = [];
    let last = 0;
    for (const match of text.matchAll(DIGIT_RUN)) {
      const start = match.index;
      if (start > last) {
        segments.push({ part: text.slice(last, start), tabular: false });
      }
      segments.push({ part: match[0], tabular: true });
      last = start + match[0].length;
    }
    if (last < text.length) {
      segments.push({ part: text.slice(last), tabular: false });
    }
    return segments.length > 0 ? segments : [{ part: text, tabular: false }];
  }
</script>

<p class="stat" class:opens-row={opensRow}>
  <span class="stat-key">{label}</span>
  <span class="stat-value">
    {#each figureSegments(value) as segment}{#if segment.tabular}<span
          class="stat-digits"
        >
          {segment.part}
        </span>{:else}{segment.part}{/if}{/each}
  </span>
  {#if context}<span class="stat-context">{context}</span>{/if}
  {#if sub}<span class="stat-sub">{sub}</span>{/if}
</p>

<style>
  .stat {
    margin: 0;
    min-inline-size: 0;
    padding: var(--space-2) var(--space-4);
    border-inline-start: 1px solid var(--almanac-rule-soft);
  }
  @media (min-width: 641px) {
    .stat.opens-row {
      border-inline-start: 0;
      padding-inline-start: 0;
    }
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
    /* The row may pass a figure token (`StatRow` does for a five-column row,
       whose values must fit its narrower ruled columns on one line); the
       default is the archive's display figure, what the four-column media
       row has always shown. `nowrap` keeps the figure one line — the token
       is sized to fit, which the run tab's spec measures at both widths. */
    font-size: var(--stat-figure-size, var(--almanac-type-display));
    font-weight: 700;
    line-height: 1.05;
    /* Tabular figures apply to the digit runs only (`figureSegments` wraps
       them in `.stat-digits`): on the whole value Lora would monospace the
       word space as well and pry number and unit apart. `nowrap` keeps the
       figure one line — the token is sized to fit, which the run tab's spec
       measures at both widths. */
    white-space: nowrap;
    color: var(--almanac-ink);
  }
  .stat-digits {
    font-variant-numeric: tabular-nums;
  }
  .stat-context,
  .stat-sub {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    line-height: 1.4;
    color: var(--almanac-ink-muted);
  }
  @media (max-width: 640px) {
    .stat {
      padding: var(--space-2) var(--space-3);
    }
    /* The row folds to two columns at the phone width, so every figure
       that opens a row drops the divider its left-hand sibling drew. */
    .stat:nth-child(odd) {
      border-inline-start: 0;
      padding-inline-start: 0;
    }
    .stat-value {
      font-size: var(
        --stat-figure-size-narrow,
        var(--stat-figure-size, var(--almanac-type-headline))
      );
    }
  }
</style>
