<script lang="ts">
  import { onMount } from "svelte";
  import { Check, Play, RefreshCw } from "@lucide/svelte";
  import {
    createTask,
    listJobs,
    listTasks,
    triggerAction,
    updateTask,
    type Job,
    type Task,
  } from "$lib/api";
  import { APP_VERSION, IROHA_TIMEZONE } from "$lib/config";
  import { formatDate } from "$lib/format";
  import { todayInTimezone } from "@iroha/shared/format/date";
  import { createAsyncResource } from "$lib/asyncResource.svelte";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import EmptyNote from "@iroha/shared/components/EmptyNote.svelte";
  import FocalBand, {
    type FocalPrimaryMetric,
    type FocalSecondaryItem,
  } from "@iroha/shared/components/FocalBand.svelte";
  import MetricTable from "@iroha/shared/components/MetricTable.svelte";
  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";
  import RouteHeader from "@iroha/shared/components/RouteHeader.svelte";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";

  const TASK_READ_LIMIT = 100;
  const COMPLETED_TASK_DISPLAY_LIMIT = 10;
  const JOB_READ_LIMIT = 30;
  const ACTION_JOB_KINDS =
    "media_sync_anilist,media_sync_bangumi,media_bridge_refresh";
  const POLL_INITIAL_DELAY_MS = 4000;
  const POLL_MAX_DELAY_MS = 30_000;
  const POLL_BACKOFF_MULTIPLIER = 1.5;

  const today = todayInTimezone(new Date(), IROHA_TIMEZONE);
  const tasksResource = createAsyncResource<Task[]>();
  const jobsResource = createAsyncResource<Job[]>();
  const openTasks = $derived(
    (tasksResource.data ?? []).filter((task) => task.status === "open"),
  );
  const dueTodayCount = $derived(
    openTasks.filter((task) => task.due_date === today).length,
  );
  const completedTasks = $derived(
    (tasksResource.data ?? [])
      .filter((task) => {
        const completed = new Date(task.completed_at ?? "");
        return (
          task.status === "completed" &&
          Number.isFinite(completed.getTime()) &&
          todayInTimezone(completed, IROHA_TIMEZONE) === today
        );
      })
      .slice(0, COMPLETED_TASK_DISPLAY_LIMIT),
  );
  const jobs = $derived(jobsResource.data ?? []);
  let tasksTarget = $state<HTMLElement>();
  let jobsTarget = $state<HTMLElement>();
  let title = $state("");
  let notes = $state("");
  let dueDate = $state(today);
  let priority = $state("0");
  let saving = $state(false);
  let createError = $state<string | null>(null);
  let finishError = $state<{ id: string; message: string } | null>(null);
  let actionError = $state<string | null>(null);
  let actionPending = $state(false);
  let taskReceipt = $state<string | null>(null);
  // Request metadata only; the resource owns errors, readiness and stale guards.
  let lastJobRead = $state<"manual" | "poll">("manual");
  const pollError = $derived(
    lastJobRead === "poll" ? jobsResource.error : null,
  );
  const jobsError = $derived(
    lastJobRead === "manual" ? jobsResource.error : null,
  );
  let pollTimer: number | null = null;
  let pollDelay = POLL_INITIAL_DELAY_MS;

  const activeJobs = $derived(
    jobs.filter((job) => job.status === "queued" || job.status === "running"),
  );
  const activeActionKinds = $derived(
    new Set(activeJobs.map((job) => job.kind)),
  );

  const primarySelection = $derived.by<{
    key: "open" | "done" | "active_jobs" | "recent_jobs";
    metric: FocalPrimaryMetric;
  } | null>(() => {
    if (tasksResource.ready && openTasks.length > 0) {
      return {
        key: "open",
        metric: {
          label: "Open tasks",
          value: String(openTasks.length),
          unit: openTasks.length === 1 ? "task" : "tasks",
          detail: "Loaded inventory",
        },
      };
    }
    if (tasksResource.ready && completedTasks.length > 0) {
      return {
        key: "done",
        metric: {
          label: "Done today",
          value: String(completedTasks.length),
          unit: completedTasks.length === 1 ? "task" : "tasks",
          detail: "from loaded inventory",
        },
      };
    }
    if (jobsResource.ready && activeJobs.length > 0) {
      return {
        key: "active_jobs",
        metric: {
          label: "Active syncs",
          value: String(activeJobs.length),
          unit: activeJobs.length === 1 ? "job" : "jobs",
          detail: "running or queued",
        },
      };
    }
    if (jobsResource.ready && jobs.length > 0) {
      return {
        key: "recent_jobs",
        metric: {
          label: "Recent syncs",
          value: String(jobs.length),
          unit: jobs.length === 1 ? "job" : "jobs",
          detail: `last ${JOB_READ_LIMIT} action jobs`,
        },
      };
    }
    return null;
  });

  const primaryMetric = $derived<FocalPrimaryMetric | undefined>(
    primarySelection?.metric,
  );

  const secondaryItems = $derived.by<FocalSecondaryItem[]>(() => {
    const items: FocalSecondaryItem[] = [];

    if (tasksResource.ready && dueTodayCount > 0) {
      items.push({
        label: "Due today",
        value: String(dueTodayCount),
        detail:
          dueTodayCount === 1 ? "open task due today" : "open tasks due today",
      });
    }

    if (
      primarySelection?.key !== "done" &&
      tasksResource.ready &&
      completedTasks.length > 0
    ) {
      items.push({
        label: "Done today",
        value: String(completedTasks.length),
        detail: "from loaded inventory",
      });
    }

    if (
      primarySelection?.key !== "active_jobs" &&
      jobsResource.ready &&
      activeJobs.length > 0
    ) {
      items.push({
        label: "Active syncs",
        value: String(activeJobs.length),
        detail: "running or queued",
      });
    } else if (
      primarySelection?.key !== "recent_jobs" &&
      jobsResource.ready &&
      jobs.length > 0
    ) {
      items.push({
        label: "Recent syncs",
        value: String(jobs.length),
        detail: `last ${JOB_READ_LIMIT} action jobs`,
      });
    }

    return items.slice(0, 3);
  });

  const focalEmptyNote = $derived.by(() => {
    if (
      tasksResource.ready &&
      openTasks.length === 0 &&
      completedTasks.length === 0
    ) {
      return "No open or completed tasks in this inventory.";
    }
    if (!tasksResource.ready && tasksResource.error) {
      return "Task inventory unavailable.";
    }
    if (!tasksResource.ready && !primarySelection) {
      return "Loading task inventory…";
    }
    return undefined;
  });

  onMount(() => {
    const onVisibilityChange = () => {
      pollDelay = POLL_INITIAL_DELAY_MS;
      schedulePolling();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void loadTasks();
    void loadJobs().finally(schedulePolling);
    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  });

  function stopPolling() {
    if (pollTimer != null) {
      window.clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function schedulePolling() {
    stopPolling();
    if (document.visibilityState === "hidden" || activeJobs.length === 0)
      return;
    pollTimer = window.setTimeout(async () => {
      pollTimer = null;
      await loadJobs("poll");
      pollDelay = activeJobs.length
        ? Math.min(
            Math.round(pollDelay * POLL_BACKOFF_MULTIPLIER),
            POLL_MAX_DELAY_MS,
          )
        : POLL_INITIAL_DELAY_MS;
      schedulePolling();
    }, pollDelay);
  }

  async function loadTasks() {
    await tasksResource.run(() => listTasks({ limit: TASK_READ_LIMIT }));
  }

  async function loadJobs(kind: "manual" | "poll" = "manual") {
    lastJobRead = kind;
    await jobsResource.run(() =>
      listJobs({ kind: ACTION_JOB_KINDS, limit: JOB_READ_LIMIT }),
    );
  }

  async function refreshJobs() {
    await loadJobs();
    schedulePolling();
  }

  async function retryPolling() {
    await loadJobs("poll");
    schedulePolling();
  }

  function failureMessage(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
  }

  async function addTask() {
    if (!title.trim() || saving) return;
    saving = true;
    createError = null;
    taskReceipt = null;
    try {
      const task = await createTask({
        title,
        notes: notes.trim() || undefined,
        due_date: dueDate || undefined,
        priority: Number(priority) || 0,
      });
      if (tasksResource.loading) tasksResource.invalidate();
      tasksResource.mutate((previous) => [
        task,
        ...(previous ?? []).filter((row) => row.id !== task.id),
      ]);
      taskReceipt = `${task.title} added.`;
      title = "";
      notes = "";
      priority = "0";
      if (!tasksResource.ready) await loadTasks();
    } catch (cause) {
      createError = failureMessage(cause);
    } finally {
      saving = false;
    }
  }

  async function finishTask(task: Task) {
    if (finishError?.id === task.id) finishError = null;
    try {
      const finished = await updateTask(task.id, "completed");
      if (tasksResource.loading) tasksResource.invalidate();
      tasksResource.mutate((previous) => [
        finished,
        ...(previous ?? []).filter((row) => row.id !== finished.id),
      ]);
    } catch (cause) {
      finishError = {
        id: task.id,
        message: `Could not complete ${task.title}: ${failureMessage(cause)}`,
      };
    }
  }

  async function runAction(
    action:
      "media-sync-anilist" | "media-sync-bangumi" | "media-bridge-refresh",
  ) {
    if (
      actionPending ||
      !jobsResource.ready ||
      jobsResource.error ||
      activeActionKinds.has(action.replaceAll("-", "_"))
    )
      return;
    actionError = null;
    actionPending = true;
    try {
      const job = await triggerAction(action);
      if (jobsResource.loading) jobsResource.invalidate();
      jobsResource.mutate((previous) => [
        job,
        ...(previous ?? []).filter((item) => item.id !== job.id),
      ]);
      schedulePolling();
    } catch (cause) {
      actionError = failureMessage(cause);
    } finally {
      actionPending = false;
    }
  }

  function actionLabel(action: string): string {
    if (action === "media_sync_anilist") return "AniList sync";
    if (action === "media_sync_bangumi") return "Bangumi sync";
    if (action === "media_bridge_refresh") return "Media bridge refresh";
    return action.replaceAll("_", " ");
  }

  function statusLabel(status: string): string {
    return status.replaceAll("_", " ");
  }

  function actionKind(action: string): string {
    return action.replaceAll("-", "_");
  }

  function actionIsActive(action: string): boolean {
    return activeActionKinds.has(actionKind(action));
  }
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
    Showing up to {TASK_READ_LIMIT} loaded tasks (up to {COMPLETED_TASK_DISPLAY_LIMIT}
    completed today) and {JOB_READ_LIMIT} recent action jobs; importer jobs excluded.
  </p>

  <FocalBand
    heading="Control room summary"
    primary={primaryMetric}
    secondary={secondaryItems}
    empty={focalEmptyNote}
  />

  <div class="admin-grid">
    <section
      class="focus-region"
      aria-labelledby="tasks-title"
      tabindex="-1"
      bind:this={tasksTarget}
    >
      <PanelFrame>
        <header class="panel-head-row">
          <div>
            <p class="eyebrow">Today</p>
            <h2 id="tasks-title" class="panel-head-title">To-go list</h2>
          </div>
          {#if tasksResource.ready || tasksResource.error}
            <span class="count">
              {tasksResource.ready
                ? `${openTasks.length} open in loaded tasks`
                : "Task count unavailable"}
            </span>
          {/if}
        </header>

        {#if tasksResource.error}
          <RetryNotice
            message={`Tasks unavailable. ${tasksResource.error}`}
            retryLabel="Retry tasks"
            onRetry={loadTasks}
            focusTarget={tasksTarget}
          />
        {/if}
        {#if createError}<p class="error" role="alert">
            Could not add task: {createError}
          </p>{/if}
        {#if finishError}<p class="error" role="alert">
            {finishError.message}
          </p>{/if}
        {#if taskReceipt}<p role="status">{taskReceipt}</p>{/if}

        <form
          class="task-form"
          onsubmit={(event) => {
            event.preventDefault();
            void addTask();
          }}
        >
          <input
            bind:value={title}
            disabled={saving}
            placeholder="Add a small task…"
            aria-label="New task"
          />
          <input
            bind:value={dueDate}
            disabled={saving}
            type="date"
            aria-label="Task due date"
          />
          <input
            bind:value={priority}
            disabled={saving}
            type="number"
            min="0"
            max="9"
            aria-label="Task priority"
            title="Priority, 0–9"
          />
          <button type="submit" disabled={saving || !title.trim()}>Add</button>
          <textarea
            bind:value={notes}
            disabled={saving}
            placeholder="Context or next step (optional)…"
            aria-label="Task notes"
            rows="2"></textarea>
        </form>

        <LoadingBoundary
          resource={tasksResource}
          preserveLayout
          label="Loading tasks…"
        >
          {#if tasksResource.ready}
            {#if openTasks.length}
              <ul class="task-list">
                {#each openTasks as task (task.id)}
                  <li>
                    <button
                      class="check-task"
                      type="button"
                      aria-label={`Complete ${task.title}`}
                      onclick={() => finishTask(task)}
                    >
                      <Check size={15} />
                    </button>
                    <span class="task-copy">
                      <strong>{task.title}</strong>
                      {#if task.notes}<p>{task.notes}</p>{/if}
                      <small>
                        {task.due_date === today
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

            {#if completedTasks.length}
              <div class="completed-block">
                <p class="eyebrow">Completed today</p>
                {#each completedTasks as task (task.id)}
                  <span>{task.title} · p{task.priority}</span>
                {/each}
              </div>
            {/if}
          {/if}
        </LoadingBoundary>
      </PanelFrame>
    </section>

    <PanelFrame title="Start background work">
      {#snippet meta()}
        <Play size={17} class="panel-icon" />
      {/snippet}
      <p class="panel-copy">
        These use the durable worker queue and can be safely followed below.
      </p>
      {#if actionError}<p class="error" role="alert">
          Could not start action: {actionError}
        </p>{/if}
      {#if !jobsResource.ready || jobsResource.error}<p class="panel-copy">
          Recover the job status read before starting an action.
        </p>{/if}
      <div class="action-list">
        <button
          type="button"
          disabled={actionPending ||
            !jobsResource.ready ||
            !!jobsResource.error ||
            actionIsActive("media-sync-anilist")}
          onclick={() => runAction("media-sync-anilist")}
        >
          <span>
            <strong>AniList</strong><small>
              {actionIsActive("media-sync-anilist")
                ? "Sync already running"
                : "Refresh anime and manga"}
            </small>
          </span><Play size={15} />
        </button>
        <button
          type="button"
          disabled={actionPending ||
            !jobsResource.ready ||
            !!jobsResource.error ||
            actionIsActive("media-sync-bangumi")}
          onclick={() => runAction("media-sync-bangumi")}
        >
          <span>
            <strong>Bangumi</strong><small>
              {actionIsActive("media-sync-bangumi")
                ? "Sync already running"
                : "Refresh the Chinese catalog"}
            </small>
          </span><Play size={15} />
        </button>
        <button
          type="button"
          disabled={actionPending ||
            !jobsResource.ready ||
            !!jobsResource.error ||
            actionIsActive("media-bridge-refresh")}
          onclick={() => runAction("media-bridge-refresh")}
        >
          <span>
            <strong>Media bridge</strong><small>
              {actionIsActive("media-bridge-refresh")
                ? "Refresh already running"
                : "Re-fetch the Bangumi/AniList crosswalk"}
            </small>
          </span><Play size={15} />
        </button>
      </div>
    </PanelFrame>
  </div>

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
          onclick={() => void refreshJobs()}
          aria-label="Refresh jobs"
        >
          <RefreshCw size={15} />
        </button>
      </header>

      {#if jobsError}
        <RetryNotice
          message={`Jobs unavailable. ${jobsError}`}
          retryLabel="Retry jobs"
          onRetry={refreshJobs}
          focusTarget={jobsTarget}
        />
      {/if}
      {#if pollError}
        <RetryNotice
          message={`Job polling failed. Last observed jobs remain available. ${pollError}`}
          retryLabel="Retry job polling"
          onRetry={retryPolling}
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
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .panel-copy {
    color: var(--text-muted);
    font-size: 0.85rem;
    line-height: 1.5;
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
  .action-list button {
    padding: 0 0.9rem;
    cursor: pointer;
  }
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
  .check-task,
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
  .action-list {
    display: grid;
    gap: 0.5rem;
  }
  .action-list button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 3.8rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 2px);
    background: transparent;
    color: var(--text);
    text-align: left;
  }
  .action-list span {
    display: grid;
    gap: 0.2rem;
  }
  .action-list small {
    color: var(--text-muted);
  }
  .panel-icon {
    color: var(--accent);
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
