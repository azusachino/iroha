import { onMount } from "svelte";
import {
  createTask,
  listJobs,
  listTasks,
  triggerAction,
  updateTask,
  type Job,
  type Task,
} from "$lib/api";
import { createAsyncResource } from "$lib/asyncResource.svelte";

import type { FocalPrimaryMetric } from "@iroha/shared/components/FocalBand.svelte";

import {
  ACTION_JOB_KINDS,
  COMPLETED_TASK_DISPLAY_LIMIT,
  JOB_READ_LIMIT,
  POLL_BACKOFF_MULTIPLIER,
  POLL_INITIAL_DELAY_MS,
  POLL_MAX_DELAY_MS,
  TASK_READ_LIMIT,
  actionIsActive as actionMatches,
  actionLabel,
  activeActionKindsFrom,
  activeJobsFrom,
  completedTasksTodayFrom,
  dueTodayCountFrom,
  failureMessage,
  focalEmptyNoteFor,
  openTasksFrom,
  primarySelectionFor,
  secondaryItemsFor,
  statusLabel,
  todayInIroha,
} from "./to-go-helpers";

// All state, polling, and actions for the To-go route. The template owns the
// layout; this owns what the two panels and the focal band read.
export function createToGoState() {
  const today = todayInIroha();
  const tasksResource = createAsyncResource<Task[]>();
  const jobsResource = createAsyncResource<Job[]>();
  const openTasks = $derived(openTasksFrom(tasksResource.data ?? []));
  const dueTodayCount = $derived(dueTodayCountFrom(openTasks, today));
  const completedTasks = $derived(
    completedTasksTodayFrom(tasksResource.data ?? [], today),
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

  const activeJobs = $derived(activeJobsFrom(jobs));
  const activeActionKinds = $derived(activeActionKindsFrom(activeJobs));
  const readings = $derived({
    tasksReady: tasksResource.ready,
    tasksError: tasksResource.error,
    jobsReady: jobsResource.ready,
    openTasks,
    completedTasks,
    activeJobs,
    jobs,
    dueTodayCount,
  });
  const primarySelection = $derived(primarySelectionFor(readings));
  const primaryMetric = $derived<FocalPrimaryMetric | undefined>(
    primarySelection?.metric,
  );

  const secondaryItems = $derived(
    secondaryItemsFor(readings, primarySelection),
  );
  const focalEmptyNote = $derived(
    focalEmptyNoteFor(readings, primarySelection),
  );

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

  function actionActive(action: string): boolean {
    return actionMatches(action, activeActionKinds);
  }

  return {
    tasksResource,
    jobsResource,
    get tasksTarget() {
      return tasksTarget;
    },
    set tasksTarget(value: HTMLElement | undefined) {
      tasksTarget = value;
    },
    get jobsTarget() {
      return jobsTarget;
    },
    set jobsTarget(value: HTMLElement | undefined) {
      jobsTarget = value;
    },
    get title() {
      return title;
    },
    set title(value: string) {
      title = value;
    },
    get notes() {
      return notes;
    },
    set notes(value: string) {
      notes = value;
    },
    get dueDate() {
      return dueDate;
    },
    set dueDate(value: string) {
      dueDate = value;
    },
    get priority() {
      return priority;
    },
    set priority(value: string) {
      priority = value;
    },
    get saving() {
      return saving;
    },
    get createError() {
      return createError;
    },
    get finishError() {
      return finishError;
    },
    get actionError() {
      return actionError;
    },
    get actionPending() {
      return actionPending;
    },
    get taskReceipt() {
      return taskReceipt;
    },
    get pollError() {
      return pollError;
    },
    get jobsError() {
      return jobsError;
    },
    get openTasks() {
      return openTasks;
    },
    get completedTasks() {
      return completedTasks;
    },
    get jobs() {
      return jobs;
    },
    get activeJobs() {
      return activeJobs;
    },
    get primaryMetric() {
      return primaryMetric;
    },
    get secondaryItems() {
      return secondaryItems;
    },
    get focalEmptyNote() {
      return focalEmptyNote;
    },
    get today() {
      return today;
    },
    TASK_READ_LIMIT,
    COMPLETED_TASK_DISPLAY_LIMIT,
    JOB_READ_LIMIT,
    loadTasks,
    refreshJobs,
    retryPolling,
    addTask,
    finishTask,
    runAction,
    actionLabel,
    statusLabel,
    actionIsActive: actionActive,
  };
}
