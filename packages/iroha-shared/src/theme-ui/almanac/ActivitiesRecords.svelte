<script lang="ts">
  // Almanac's records view for the Motion page: the exact activity records
  // as a ruled ledger table on the paper — the same rows, columns, states
  // and accessible names as Grapher's ActivitiesRecords (Date, Activity,
  // Distance, Duration, Pace; row links, "Load more rows", the retry
  // notices) drawn with the almanac tokens instead of the bordered tile.
  // It implements the same slice of the ActivityThemeProps contract and
  // derives nothing of its own: every value comes from the shared
  // formatters and the sport domain, exactly what Grapher's table reads.
  import { tick } from "svelte";
  import type { ActivityThemeProps } from "../../view-contracts/activity-view";
  import RetryNotice from "../components/RetryNotice.svelte";
  import RuledSection from "./RuledSection.svelte";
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
  <RuledSection label="Activity records">
    {#if recordsScope}<p class="scope-line">{recordsScope}</p>{/if}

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
      <p class="note">No activity sessions in this observed scope.</p>
    {:else if activities.length}
      <div
        class="table-wrap"
        role="region"
        tabindex="0"
        aria-label="Motion exact activity records"
      >
        <table aria-label="Motion exact activity records">
          <caption class="sr-only">Motion exact activity records</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Activity</th>
              <th scope="col">Distance</th>
              <th scope="col">Duration</th>
              <th scope="col">Pace</th>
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
                <td class="cell-date">
                  {formatDateOnly(activity.started_at, activity.timezone)}
                </td>
                <th scope="row" class="cell-activity">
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
                </th>
                <td class="cell-figure">
                  {formatDistance(activity.distance_m)}
                </td>
                <td class="cell-figure">
                  {formatDuration(
                    activity.duration_s ?? activity.moving_time_s,
                  )}
                </td>
                <td class="cell-figure">
                  {formatPace(activity.avg_pace_s_per_km)}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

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
  </RuledSection>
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

  .scope-line {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .status-note,
  .note {
    margin: var(--space-2) 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .table-wrap {
    overflow-x: auto;
    min-width: 0;
  }

  .table-wrap:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  table {
    /* The ruled ledger keeps its columns legible and scrolls inside its
       region at the phone width instead of squeezing or overflowing. */
    width: 100%;
    min-width: 44rem;
    border-collapse: collapse;
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }

  th,
  td {
    padding: var(--space-2) var(--space-3);
    border-block-end: 1px solid var(--almanac-rule-soft);
    text-align: left;
    white-space: nowrap;
  }

  thead th {
    padding-block-start: var(--space-3);
    color: var(--almanac-ink-muted);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  tbody th {
    font-weight: 400;
  }

  .cell-date,
  .cell-figure {
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }

  .cell-activity {
    min-width: 0;
  }

  .activity-row a {
    display: inline-flex;
    align-items: center;
    min-height: var(--control-target-min);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
    font-size: 1rem;
    font-weight: 700;
    text-decoration: none;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .activity-row a:hover {
    color: var(--almanac-accent);
  }

  .activity-row a:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .activity-row:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: -2px;
  }

  .sport-small {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin-block-start: var(--space-1);
    color: var(--almanac-ink-muted);
    font-size: var(--type-caption);
    white-space: nowrap;
  }

  .load-more {
    justify-self: start;
    min-height: var(--control-height);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-label);
    cursor: pointer;
  }

  .load-more:hover:not(:disabled) {
    border-color: var(--almanac-accent);
    color: var(--almanac-accent);
  }

  .load-more:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .load-more:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
