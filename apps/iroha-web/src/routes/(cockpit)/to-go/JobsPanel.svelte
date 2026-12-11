<script lang="ts">
  import { RefreshCw } from "@lucide/svelte";

  import type { AsyncResource } from "$lib/asyncResource.svelte";
  import type { Job } from "$lib/api";
  import { formatDate } from "$lib/format";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import EmptyNote from "@iroha/shared/components/EmptyNote.svelte";
  import MetricTable from "@iroha/shared/components/MetricTable.svelte";
  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";

  import { actionLabel, statusLabel } from "./to-go-helpers";

  let {
    jobsResource,
    jobs,
    jobsError,
    pollError,
    onRefresh,
    onRetryPolling,
  }: {
    jobsResource: AsyncResource<Job[]>;
    jobs: Job[];
    jobsError: string | null;
    pollError: string | null;
    onRefresh: () => void;
    onRetryPolling: () => void;
  } = $props();

  let jobsTarget = $state<HTMLElement>();
</script>

<section
  class="focus-region"
  aria-labelledby="queue-title"
  tabindex="-1"
  bind:this={jobsTarget}
>
  <PanelFrame>
    <header class="panel-head-row">
      <div>
        <p class="eyebrow">System work</p>
        <h2 id="queue-title" class="panel-head-title">Recent syncs</h2>
      </div>
      <button
        class="refresh"
        type="button"
        onclick={() => void onRefresh()}
        aria-label="Refresh jobs"
      >
        <RefreshCw size={15} />
      </button>
    </header>

    {#if jobsError}
      <RetryNotice
        message={`Jobs unavailable. ${jobsError}`}
        retryLabel="Retry jobs"
        onRetry={onRefresh}
        focusTarget={jobsTarget}
      />
    {/if}
    {#if pollError}
      <RetryNotice
        message={`Job polling failed. Last observed jobs remain available. ${pollError}`}
        retryLabel="Retry job polling"
        onRetry={onRetryPolling}
        focusTarget={jobsTarget}
      />
    {/if}
    <LoadingBoundary
      resource={jobsResource}
      preserveLayout
      label="Loading jobs…"
    >
      {#if jobsResource.ready}
        {#if jobs.length}
          <MetricTable
            ariaLabel="Recent syncs table"
            scrollLabel="Recent syncs table"
            dense
          >
            <thead>
              <tr>
                <th>Action</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {#each jobs as job (job.id)}
                <tr>
                  <td>
                    <span class="job-cell">
                      <span class={`job-dot ${job.status}`} aria-hidden="true"
                      ></span>
                      <strong>{actionLabel(job.kind)}</strong>
                    </span>
                  </td>
                  <td>
                    {job.status === "failed" && job.error_message
                      ? job.error_message
                      : `${statusLabel(job.status)} · ${job.attempts}/${job.max_attempts} attempts`}
                  </td>
                  <td>
                    <time datetime={job.created_at}>
                      {formatDate(job.created_at)}
                    </time>
                  </td>
                </tr>
              {/each}
            </tbody>
          </MetricTable>
        {:else}
          <EmptyNote text="No jobs have run yet." />
        {/if}
      {/if}
    </LoadingBoundary>
  </PanelFrame>
</section>

<style>
  .panel-head-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-3);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
  }
  .panel-head-title {
    margin: 0;
    font-size: var(--type-title-small);
    font-weight: 700;
    line-height: 1.25;
  }
  .eyebrow {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .job-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
  }
  .job-dot {
    flex: 0 0 auto;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: var(--text-muted);
  }
  .job-dot.queued {
    background: var(--accent-2);
  }
  .job-dot.running {
    background: var(--accent);
    box-shadow: 0 0 0.5rem var(--accent);
  }
  .job-dot.completed {
    background: var(--color-positive);
  }
  .job-dot.failed {
    background: var(--danger);
  }
  .refresh {
    display: grid;
    flex: 0 0 auto;
    width: 2rem;
    height: 2rem;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  :is(button):focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .focus-region {
    min-width: 0;
  }
  .focus-region:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }
</style>
