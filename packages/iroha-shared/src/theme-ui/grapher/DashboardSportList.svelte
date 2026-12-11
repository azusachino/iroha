<script lang="ts">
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
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  .sport-list {
    display: grid;
    gap: 0.2rem;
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
    padding: 0.5rem 0.2rem;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .sport-row:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }

  .sport-row:hover .sport-name {
    color: var(--accent);
  }

  .sport-name {
    overflow: hidden;
    font-size: var(--type-label);
    font-weight: 650;
    text-overflow: ellipsis;
    text-transform: capitalize;
    white-space: nowrap;
  }

  .sport-count {
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-variant-numeric: tabular-nums;
  }
</style>
