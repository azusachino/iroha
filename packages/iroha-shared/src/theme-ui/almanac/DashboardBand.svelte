<script lang="ts">
  // The Overview's period band in Almanac: the ruled region Grapher names
  // "Last N months", carrying the same `Distance chart range` group with
  // the same button names and pressed state, the figures as a ruled stat
  // row (the primary period distance with its activities-and-duration
  // line, then the movement, sleep and library readings), the explore
  // links with Grapher's names, and the joined empty-note line. It owns
  // placement and dressing only — every value arrives through the shared
  // `dashboardView` view model via the composition.
  import type { DashboardPeriod } from "../grapher/dashboard-view";
  import type { StatFigureData } from "./StatRow.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";

  let {
    label,
    figures,
    exploreItems,
    emptyNotes,
    periods,
    period,
    onPeriod,
  }: {
    /** The section label — the view model's "Last N months". */
    label: string;
    /** The band's ruled figures, primary first. */
    figures: StatFigureData[];
    /** The secondary readings' explore links, name and destination. */
    exploreItems: { href: string; linkLabel: string }[];
    /** The view model's empty notes, joined for one line. */
    emptyNotes: string[];
    periods: DashboardPeriod[];
    period: DashboardPeriod;
    onPeriod: (months: DashboardPeriod) => void;
  } = $props();
</script>

<RuledSection {label}>
  <div class="band-head">
    <div class="period-control" role="group" aria-label="Distance chart range">
      {#each periods as months (months)}
        <button
          type="button"
          aria-label={`${months}M: Last ${months} months`}
          aria-pressed={period === months}
          class:selected={period === months}
          onclick={() => onPeriod(months)}>{months}M</button
        >
      {/each}
    </div>
  </div>
  <StatRow {figures} ariaLabel="Overview figures" columns={figures.length} />
  {#if exploreItems.length}
    <p class="explore-row">
      {#each exploreItems as item (item.href)}
        <a class="explore-link" href={item.href}>{item.linkLabel}</a>
      {/each}
    </p>
  {/if}
  {#if emptyNotes.length}
    <p class="empty-line">{emptyNotes.join(" · ")}</p>
  {/if}
</RuledSection>

<style>
  /* The control sits right-aligned over the figure row. */
  .band-head {
    display: flex;
    justify-content: flex-end;
    padding-block-end: var(--space-2);
  }

  .period-control {
    display: inline-flex;
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
  }

  .period-control button {
    min-width: 2.45rem;
    min-height: var(--control-target-min);
    padding: 0.25rem 0.55rem;
    border: 0;
    background: transparent;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .period-control button + button {
    border-inline-start: 1px solid var(--almanac-rule-soft);
  }

  .period-control button:hover {
    color: var(--almanac-ink);
  }

  .period-control button.selected {
    background: var(--almanac-accent);
    color: var(--almanac-paper);
  }

  .period-control button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .explore-link {
    display: inline-flex;
    align-items: center;
    min-height: var(--control-target-min);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    text-decoration: none;
    color: var(--almanac-accent);
  }

  .explore-link:hover {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .explore-link:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .explore-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-5);
    padding-block-start: var(--space-2);
  }

  .empty-line {
    padding-block-start: var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
</style>
