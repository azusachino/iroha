<script lang="ts">
  import { Check, Play, RefreshCw } from "@lucide/svelte";

  import { APP_VERSION } from "$lib/config";
  import { formatDate } from "$lib/format";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import EmptyNote from "@iroha/shared/components/EmptyNote.svelte";
  import FocalBand from "@iroha/shared/components/FocalBand.svelte";
  import MetricTable from "@iroha/shared/components/MetricTable.svelte";
  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";
  import RouteHeader from "@iroha/shared/components/RouteHeader.svelte";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";

  import JobsPanel from "./JobsPanel.svelte";
  import SyncPanel from "./SyncPanel.svelte";
  import { createToGoState } from "./to-go-state.svelte";

  const m = createToGoState();
</script>

<svelte:head>
  <title>iroha · To-go</title>
</svelte:head>

<section class="admin-shell">
  <RouteHeader
    title="What should happen next?"
    context="Keep today’s small intentions close, and start background work without leaving the cockpit."
  >
    {#snippet actions()}
      <span class="version-note">iroha v{APP_VERSION}</span>
    {/snippet}
  </RouteHeader>

  <p class="scope-note">
    Showing up to TASK_READ_LIMIT={m.TASK_READ_LIMIT} loaded tasks (up to COMPLETED_TASK_DISPLAY_LIMIT={m.COMPLETED_TASK_DISPLAY_LIMIT}
    completed m.today) and JOB_READ_LIMIT={m.JOB_READ_LIMIT} recent action m.jobs;
    importer jobs excluded.
  </p>

  <FocalBand
    heading="Control room summary"
    primary={m.primaryMetric}
    secondary={m.secondaryItems}
    empty={m.focalEmptyNote}
  />

  <div class="admin-grid">
    <section
      class="focus-region"
      aria-labelledby="tasks-title"
      tabindex="-1"
      bind:this={m.tasksTarget}
    >
      <PanelFrame>
        <header class="panel-head-row">
          <div>
            <p class="eyebrow">Today</p>
            <h2 id="tasks-title" class="panel-head-title">To-go list</h2>
          </div>
          {#if m.tasksResource.ready || m.tasksResource.error}
            <span class="count">
              {m.tasksResource.ready
                ? `${m.openTasks.length} open in loaded tasks`
                : "Task count unavailable"}
            </span>
          {/if}
        </header>

        {#if m.tasksResource.error}
          <RetryNotice
            message={`Tasks unavailable. ${m.tasksResource.error}`}
            retryLabel="Retry tasks"
            onRetry={m.loadTasks}
            focusTarget={m.tasksTarget}
          />
        {/if}
        {#if m.createError}<p class="error" role="alert">
            Could not add task: createError={m.createError}
          </p>{/if}
        {#if m.finishError}<p class="error" role="alert">
            {m.finishError.message}
          </p>{/if}
        {#if m.taskReceipt}<p role="status">taskReceipt={m.taskReceipt}</p>{/if}

        <form
          class="task-form"
          onsubmit={(event) => {
            event.preventDefault();
            void m.addTask();
          }}
        >
          <input
            bind:value={m.title}
            disabled={m.saving}
            placeholder="Add a small task…"
            aria-label="New task"
          />
          <input
            bind:value={m.dueDate}
            disabled={m.saving}
            type="date"
            aria-label="Task due date"
          />
          <input
            bind:value={m.priority}
            disabled={m.saving}
            type="number"
            min="0"
            max="9"
            aria-label="Task priority"
            title="Priority, 0–9"
          />
          <button type="submit" disabled={m.saving || !m.title.trim()}>
            Add
          </button>
          <textarea
            bind:value={m.notes}
            disabled={m.saving}
            placeholder="Context or next step (optional)…"
            aria-label="Task notes"
            rows="2"></textarea>
        </form>

        <LoadingBoundary
          resource={m.tasksResource}
          preserveLayout
          label="Loading tasks…"
        >
          {#if m.tasksResource.ready}
            {#if m.openTasks.length}
              <ul class="task-list">
                {#each m.openTasks as task (task.id)}
                  <li>
                    <button
                      class="check-task"
                      type="button"
                      aria-label={`Complete ${task.title}`}
                      onclick={() => m.finishTask(task)}
                    >
                      <Check size={15} />
                    </button>
                    <span class="task-copy">
                      <strong>{task.title}</strong>
                      {#if task.notes}<p>{task.notes}</p>{/if}
                      <small>
                        {task.due_date === m.today
                          ? "Today"
                          : (task.due_date ?? "No due date")}
                        · p{task.priority} · {task.source} · added {formatDate(
                          task.created_at,
                        )}
                      </small>
                    </span>
                  </li>
                {/each}
              </ul>
            {:else}
              <EmptyNote
                text="Nothing pressing. Add one thing worth carrying."
              />
            {/if}

            {#if m.completedTasks.length}
              <div class="completed-block">
                <p class="eyebrow">Completed today</p>
                {#each m.completedTasks as task (task.id)}
                  <span>{task.title} · p{task.priority}</span>
                {/each}
              </div>
            {/if}
          {/if}
        </LoadingBoundary>
      </PanelFrame>
    </section>

    <SyncPanel
      jobsReady={m.jobsResource.ready}
      jobsError={m.jobsResource.error}
      actionPending={m.actionPending}
      actionError={m.actionError}
      actionActive={m.actionIsActive}
      onRun={m.runAction}
    />
  </div>

  <JobsPanel
    jobsResource={m.jobsResource}
    jobs={m.jobs}
    jobsError={m.jobsError}
    pollError={m.pollError}
    onRefresh={() => m.refreshJobs()}
    onRetryPolling={() => m.retryPolling()}
  />
</section>

<style>
  .admin-shell {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .admin-shell > * {
    min-width: 0;
  }
  .focus-region {
    min-width: 0;
  }
  .focus-region:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }
  h2,
  p {
    margin: 0;
  }
  .scope-note {
    color: var(--text-muted);
    font-size: var(--type-caption);
    line-height: 1.45;
  }
  .eyebrow {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .version-note {
    color: var(--text-muted);
    font: 0.7rem var(--font-mono);
    white-space: nowrap;
  }
  .error {
    color: var(--danger);
  }
  .admin-grid {
    display: grid;
    grid-template-columns: 1.25fr 0.75fr;
    gap: 1rem;
    align-items: start;
  }
  .count {
    color: var(--text-muted);
    font-size: 0.75rem;
  }
  .task-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 5rem auto;
    gap: 0.45rem;
  }
  input,
  textarea,
  .task-form button {
    min-height: 2.45rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }
  input {
    min-width: 0;
    padding: 0 0.7rem;
  }
  textarea {
    grid-column: 1 / -1;
    width: 100%;
    padding: 0.55rem 0.7rem;
    resize: vertical;
  }
  .task-form button,
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  :is(button, input, textarea):focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .task-list {
    display: grid;
    gap: 0.45rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .task-list li {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    min-width: 0;
    padding: 0.65rem 0;
    border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
  }
  .check-task {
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
  .task-copy {
    display: grid;
    gap: 0.2rem;
    min-width: 0;
  }
  .task-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .task-copy small,
  .task-copy p {
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .task-copy p {
    margin: 0;
    overflow: hidden;
    font-size: 0.82rem;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .completed-block {
    display: grid;
    gap: 0.35rem;
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .task-copy {
    display: grid;
    gap: 0.2rem;
    min-width: 0;
  }
  .task-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .task-copy small,
  .task-copy p {
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .task-copy p {
    margin: 0;
    overflow: hidden;
    font-size: 0.82rem;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .completed-block {
    display: grid;
    gap: 0.35rem;
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  @media (max-width: 768px) {
    .admin-grid {
      grid-template-columns: 1fr;
    }
    .task-form {
      grid-template-columns: 1fr 1fr;
    }
    .task-form input:first-child {
      grid-column: 1 / -1;
    }
  }
</style>
