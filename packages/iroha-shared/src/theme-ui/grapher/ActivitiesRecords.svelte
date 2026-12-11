<script lang="ts">
  import { tick } from "svelte";
  import type { ActivityThemeProps } from "../../view-contracts/activity-view";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import {
    formatDateOnly,
    formatDistance,
    formatDuration,
    formatPace,
  } from "../../format/format";
  import { sportLabel } from "../../domain/sport";
  import { sportIcon } from "../../domain/sport-icons";

  let {
    activities,
    recordsScope,
    recordsReady,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMoreError = null,
    onLoadMore,
    onRetryRecords,
    onOpenDetail,
  }: Pick<
    ActivityThemeProps,
    | "activities"
    | "recordsScope"
    | "recordsReady"
    | "loading"
    | "error"
    | "hasMore"
    | "loadingMore"
    | "loadMoreError"
    | "onLoadMore"
    | "onRetryRecords"
    | "onOpenDetail"
  > = $props();

  let recordsPanel = $state<HTMLElement>();

  async function handleRetryRecords(): Promise<void> {
    await onRetryRecords();
    await tick();
    if (
      (document.activeElement === recordsPanel ||
        document.activeElement === document.body) &&
      recordsPanel?.isConnected
    ) {
      const region = recordsPanel.querySelector<HTMLElement>("section");
      if (region) {
        region.tabIndex = -1;
        region.focus({ preventScroll: true });
      }
    }
  }

  function openActivity(event: MouseEvent, id: string): void {
    if ((event.target as HTMLElement).closest("a, button")) return;
    onOpenDetail(id);
  }

  function openActivityFromKeyboard(event: KeyboardEvent, id: string): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpenDetail(id);
  }
</script>

<div
  class="read-state"
  aria-label="Activity records"
  tabindex="-1"
  bind:this={recordsPanel}
>
  <PanelFrame title="Activity records">
    {#snippet meta()}
      {#if recordsScope}<span>{recordsScope}</span>{/if}
    {/snippet}

    {#if error}
      <RetryNotice
        message={`Could not load activity data: ${error}`}
        onRetry={handleRetryRecords}
        retryLabel="Retry activities"
        focusTarget={recordsPanel}
      />
    {/if}

    {#if loading && !recordsReady}
      <p class="status-note" role="status">Loading activity data…</p>
    {:else if recordsReady && activities.length === 0}
      <EmptyNote text="No activity sessions in this observed scope." />
    {:else if activities.length}
      <MetricTable
        ariaLabel="Motion exact activity records"
        scrollLabel="Motion exact activity records"
        caption="Motion exact activity records"
        minWidth="44rem"
        nowrap
        dense
      >
        <thead>
          <tr>
            <th>Date</th>
            <th>Activity</th>
            <th>Distance</th>
            <th>Duration</th>
            <th>Pace</th>
          </tr>
        </thead>
        <tbody>
          {#each activities as activity (activity.id)}
            <tr
              class="activity-row"
              role="link"
              tabindex="0"
              onclick={(event) => openActivity(event, activity.id)}
              onkeydown={(event) =>
                openActivityFromKeyboard(event, activity.id)}
            >
              <td>{formatDateOnly(activity.started_at, activity.timezone)}</td>
              <td>
                <a href={`/motion/${activity.id}`}>
                  {activity.title || sportLabel(activity.sport_type)}
                </a>
                <small class="sport-small">
                  {#if sportIcon(activity.sport_type)}
                    {@const Icon = sportIcon(activity.sport_type)}
                    <Icon size={11} aria-hidden="true" />
                  {/if}
                  {sportLabel(activity.sport_type)}
                </small>
              </td>
              <td>{formatDistance(activity.distance_m)}</td>
              <td>
                {formatDuration(activity.duration_s ?? activity.moving_time_s)}
              </td>
              <td>{formatPace(activity.avg_pace_s_per_km)}</td>
            </tr>
          {/each}
        </tbody>
      </MetricTable>

      {#if loadMoreError}
        <RetryNotice
          message={`Could not load the next activity page: ${loadMoreError}. Observed rows and cursor are retained.`}
          retryLabel="Retry more activities"
          onRetry={onLoadMore}
          focusTarget={recordsPanel}
        />
      {/if}

      {#if hasMore}
        <button
          class="load-more"
          type="button"
          onclick={onLoadMore}
          disabled={loadingMore}
        >
          {loadingMore ? "Loading…" : "Load more rows"}
        </button>
      {/if}
    {/if}
  </PanelFrame>
</div>

<style>
  .read-state {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }

  .read-state > * {
    min-width: 0;
  }

  .status-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-label);
  }

  .activity-row {
    cursor: pointer;
    transition: background-color var(--motion-micro);
  }

  .activity-row:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  }

  .activity-row:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: -2px;
  }

  .activity-row a {
    display: inline-flex;
    align-items: center;
    min-height: var(--control-target-min);
    color: var(--text);
    font-weight: 700;
    text-decoration: none;
  }

  .activity-row a:hover {
    color: var(--accent);
  }

  .activity-row a:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
    border-radius: var(--radius-sm);
  }

  .sport-small {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  .load-more {
    justify-self: start;
    min-height: var(--control-height);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--type-label);
    cursor: pointer;
  }

  .load-more:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }
</style>
