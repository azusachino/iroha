<script lang="ts">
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
{:else}
  <p class="empty-note">No movement records to show yet.</p>
{/if}

<style>
  .empty-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-caption);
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
    color: var(--text);
    font: inherit;
    font-weight: 700;
    line-height: var(--control-target-min);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .activity-link:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }

  .activity-link:hover {
    color: var(--accent);
  }
</style>
