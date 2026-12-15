<script lang="ts">
  // One ruled Almanac figure for the day in figures (D3): a large serif
  // number, its goal beside it, a muted provenance line, and a hairline
  // progress rule under the row — the ring gauge's replacement, so the day's
  // progress reads as set figures, never a radial arc. `pct` omitted means
  // the figure has nothing to progress against (steps, distance) and no rule
  // is drawn.
  let {
    label,
    value,
    goal,
    note,
    pct,
    color,
  }: {
    /** The small-caps key naming the figure (Move, Exercise, Steps). */
    label: string;
    /** The large serif number. */
    value: string;
    /** The goal beside the number, e.g. "/ 600 kcal". */
    goal?: string;
    /** The muted provenance line, e.g. "goal from Nov 7". */
    note?: string;
    /** Progress toward the goal, 0–100. Omit for a figure without one. */
    pct?: number;
    /** The progress rule's fill colour (the ring's own mark colour). */
    color?: string;
  } = $props();
</script>

<div class="fig">
  <p class="fig-line">
    <span class="n">{value}</span>
    {#if goal}<span class="g">{goal}</span>{/if}
    <span class="l">{label}</span>
  </p>
  {#if pct != null}
    <div class="prog" aria-hidden="true">
      <i
        style={`width:${Math.min(100, Math.max(0, pct))}%;background:${color ?? "var(--almanac-accent)"}`}
      ></i>
    </div>
  {/if}
  {#if note}<span class="note">{note}</span>{/if}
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
  .prog {
    height: 3px;
    background: var(--almanac-rule-soft);
    margin-block-start: calc(var(--space-1) * -1);
    margin-block-end: var(--space-2);
  }
  .prog i {
    display: block;
    height: 100%;
  }
  .note {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  @media (max-width: 760px) {
    .n {
      font-size: var(--almanac-type-headline);
    }
  }
</style>
