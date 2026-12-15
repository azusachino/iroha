<script lang="ts">
  // Almanac's sport list for the Overview: the same rows, accessible names
  // and empty note as Grapher's DashboardSportList — one button per sport
  // that opens Motion filtered by it — drawn as ruled rows on the paper.
  // It derives nothing of its own: the rows are the shared view model's
  // top sports and the counts read through the shared `formatMetricValue`.
  import { formatMetricValue } from "../../format/format";

  let {
    sports,
    onOpenSport,
  }: {
    sports: { key: string; activity_count: number }[];
    onOpenSport: (sport: string) => void;
  } = $props();
</script>

{#if sports.length}
  <ul class="sport-list">
    {#each sports as sport (sport.key)}
      <li>
        <button
          class="sport-row"
          type="button"
          aria-label={`${sport.key.replaceAll("_", " ")}: ${sport.activity_count} activity records`}
          onclick={() => onOpenSport(sport.key)}
        >
          <span class="sport-name">{sport.key.replaceAll("_", " ")}</span>
          <span class="sport-count">
            {formatMetricValue(sport.activity_count, "count")}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{:else}
  <p class="empty-note">No activity categories to compare yet.</p>
{/if}

<style>
  .empty-note {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .sport-list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sport-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.35rem 0.7rem;
    width: 100%;
    min-height: var(--control-target-min);
    padding: var(--space-2) 0;
    border: 0;
    border-block-end: 1px solid var(--almanac-rule-soft);
    background: transparent;
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
    text-align: left;
    cursor: pointer;
  }

  .sport-row:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .sport-row:hover .sport-name {
    color: var(--almanac-accent);
  }

  .sport-name {
    overflow: hidden;
    font-size: var(--type-label);
    font-weight: 700;
    text-overflow: ellipsis;
    text-transform: capitalize;
    white-space: nowrap;
  }

  .sport-count {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink-muted);
  }
</style>
