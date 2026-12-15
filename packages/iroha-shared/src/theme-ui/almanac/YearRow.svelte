<script lang="ts">
  // The Almanac year row: the archive's years as a row of serif figures, the
  // selected one in the accent underline (prototype's `.years`). Buttons with
  // `aria-pressed` stay keyboard operable and announce the selected year, and
  // the row wraps at the phone width instead of overflowing the page.
  let {
    years,
    selected,
    onSelectYear,
  }: {
    years: { value: string; label: string }[];
    selected: string;
    onSelectYear: (value: string) => void;
  } = $props();
</script>

<div class="years" role="group" aria-label="Archive year">
  {#each years as year (year.value)}
    <button
      type="button"
      class="year"
      class:selected={year.value === selected}
      aria-pressed={year.value === selected}
      onclick={() => onSelectYear(year.value)}
    >
      {year.label}
    </button>
  {/each}
</div>

<style>
  .years {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-4);
  }
  .year {
    position: relative;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    font-family: var(--almanac-font-serif);
    font-size: 0.9375rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
    color: var(--almanac-ink-muted);
  }
  .year[aria-pressed="true"] {
    color: var(--almanac-ink);
  }
  /* The accent underline rides on a pseudo-element so selecting a year never
     shifts the row, and it survives forced colors where a shadow would not. */
  .year[aria-pressed="true"]::after {
    content: "";
    position: absolute;
    inset: auto 0 -0.15em;
    border-block-end: 2px solid var(--almanac-accent);
  }
  .year:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 3px;
  }
</style>
