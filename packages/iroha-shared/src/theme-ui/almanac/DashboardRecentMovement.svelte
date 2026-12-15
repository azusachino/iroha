<script lang="ts">
  // Almanac's recent-movement table for the Overview: the same columns,
  // row buttons, empty note and region wiring as Grapher's
  // DashboardRecentMovement — the shared `MetricTable` supplies the exact
  // table and its scrolling region, and the shared formatters supply every
  // value — dressed onto the paper with the almanac tokens below.
  import MetricTable from "../../components/MetricTable.svelte";
  import type { DashboardThemeProps } from "../../view-contracts/dashboard-view";
  import {
    formatDate,
    formatDistance,
    formatDuration,
  } from "../../format/format";

  let {
    activities,
    onOpenActivity,
  }: Pick<DashboardThemeProps, "activities" | "onOpenActivity"> = $props();
</script>

{#if activities.length}
  <div class="movement">
    <MetricTable
      ariaLabel="Recent movement"
      caption="Recent movement records with distance and duration"
      nowrap
      dense
    >
      <thead>
        <tr>
          <th>Date</th>
          <th>Activity</th>
          <th>Distance</th>
          <th>Duration</th>
        </tr>
      </thead>
      <tbody>
        {#each activities.slice(0, 8) as activity (activity.id)}
          <tr>
            <td>{formatDate(activity.started_at, activity.timezone)}</td>
            <td>
              <button
                class="activity-link"
                type="button"
                onclick={() => onOpenActivity(activity.id)}
                >{activity.title || activity.sport_type}</button
              >
            </td>
            <td>{formatDistance(activity.distance_m)}</td>
            <td>
              {formatDuration(activity.duration_s ?? activity.moving_time_s)}
            </td>
          </tr>
        {/each}
      </tbody>
    </MetricTable>
  </div>
{:else}
  <p class="empty-note">No movement records to show yet.</p>
{/if}

<style>
  .empty-note {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  /* The shared metric table's exact values, ruled onto the paper. */
  .movement :global(table) {
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }

  .movement :global(thead th) {
    color: var(--almanac-ink-muted);
    font-weight: 400;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .movement :global(tbody th),
  .movement :global(td) {
    border-block-end: 1px solid var(--almanac-rule-soft);
  }

  .movement :global(tbody tr:last-child th),
  .movement :global(tbody tr:last-child td) {
    border-block-end: 0;
  }

  .activity-link {
    display: block;
    max-width: 16rem;
    min-width: var(--control-target-min);
    min-height: var(--control-target-min);
    overflow: hidden;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--almanac-ink);
    font: inherit;
    font-family: var(--almanac-font-serif);
    font-size: 1rem;
    font-weight: 700;
    line-height: var(--control-target-min);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .activity-link:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .activity-link:hover {
    color: var(--almanac-accent);
  }
</style>
