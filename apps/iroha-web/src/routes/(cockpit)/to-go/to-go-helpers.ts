import type { Job, Task } from "$lib/api";
import type {
  FocalPrimaryMetric,
  FocalSecondaryItem,
} from "@iroha/shared/components/FocalBand.svelte";
import { todayInTimezone } from "@iroha/shared/format/date";
import { IROHA_TIMEZONE } from "$lib/config";

// The To-go screen reads two small inventories -- tasks and background jobs --
// and states them as one focal band plus two lists. These are the readings and
// labels, kept pure so the page only wires them up.
export const TASK_READ_LIMIT = 100;
export const COMPLETED_TASK_DISPLAY_LIMIT = 10;
export const JOB_READ_LIMIT = 30;
export const ACTION_JOB_KINDS =
  "media_sync_anilist,media_sync_bangumi,media_bridge_refresh";
export const POLL_INITIAL_DELAY_MS = 4000;
export const POLL_MAX_DELAY_MS = 30_000;
export const POLL_BACKOFF_MULTIPLIER = 1.5;

export function todayInIroha(): string {
  return todayInTimezone(new Date(), IROHA_TIMEZONE);
}

export function openTasksFrom(tasks: Task[]): Task[] {
  return tasks.filter((task) => task.status === "open");
}

export function dueTodayCountFrom(openTasks: Task[], today: string): number {
  return openTasks.filter((task) => task.due_date === today).length;
}

// Completed today means completed today, in Iroha's timezone -- not "due
// today", which is a different fact about the same task.
export function completedTasksTodayFrom(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((task) => {
      const completed = new Date(task.completed_at ?? "");
      return (
        task.status === "completed" &&
        Number.isFinite(completed.getTime()) &&
        todayInTimezone(completed, IROHA_TIMEZONE) === today
      );
    })
    .slice(0, COMPLETED_TASK_DISPLAY_LIMIT);
}

export function activeJobsFrom(jobs: Job[]): Job[] {
  return jobs.filter(
    (job) => job.status === "queued" || job.status === "running",
  );
}

export function activeActionKindsFrom(activeJobs: Job[]): Set<string> {
  return new Set(activeJobs.map((job) => job.kind));
}

export function failureMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function actionLabel(action: string): string {
  if (action === "media_sync_anilist") return "AniList sync";
  if (action === "media_sync_bangumi") return "Bangumi sync";
  if (action === "media_bridge_refresh") return "Media bridge refresh";
  return action.replaceAll("_", " ");
}

export function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export function actionKind(action: string): string {
  return action.replaceAll("-", "_");
}

export function actionIsActive(
  action: string,
  activeKinds: Set<string>,
): boolean {
  return activeKinds.has(actionKind(action));
}

export type FocalKey = "open" | "done" | "active_jobs" | "recent_jobs";

export interface FocalSelection {
  key: FocalKey;
  metric: FocalPrimaryMetric;
}

export interface ToGoReadings {
  tasksReady: boolean;
  tasksError: string | null;
  jobsReady: boolean;
  openTasks: Task[];
  completedTasks: Task[];
  activeJobs: Job[];
  jobs: Job[];
  dueTodayCount: number;
}

// The band states the single most useful fact first, then the others below.
export function primarySelectionFor(
  input: ToGoReadings,
): FocalSelection | null {
  const { tasksReady, jobsReady, openTasks, completedTasks, activeJobs, jobs } =
    input;
  if (tasksReady && openTasks.length > 0) {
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
  if (tasksReady && completedTasks.length > 0) {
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
  if (jobsReady && activeJobs.length > 0) {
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
  if (jobsReady && jobs.length > 0) {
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
}

export function secondaryItemsFor(
  input: ToGoReadings,
  primary: FocalSelection | null,
): FocalSecondaryItem[] {
  const { tasksReady, jobsReady, completedTasks, activeJobs, jobs } = input;
  const items: FocalSecondaryItem[] = [];

  if (tasksReady && input.dueTodayCount > 0) {
    items.push({
      label: "Due today",
      value: String(input.dueTodayCount),
      detail:
        input.dueTodayCount === 1
          ? "open task due today"
          : "open tasks due today",
    });
  }

  if (primary?.key !== "done" && tasksReady && completedTasks.length > 0) {
    items.push({
      label: "Done today",
      value: String(completedTasks.length),
      detail: "from loaded inventory",
    });
  }

  if (primary?.key !== "active_jobs" && jobsReady && activeJobs.length > 0) {
    items.push({
      label: "Active syncs",
      value: String(activeJobs.length),
      detail: "running or queued",
    });
  } else if (primary?.key !== "recent_jobs" && jobsReady && jobs.length > 0) {
    items.push({
      label: "Recent syncs",
      value: String(jobs.length),
      detail: `last ${JOB_READ_LIMIT} action jobs`,
    });
  }

  return items.slice(0, 3);
}

export function focalEmptyNoteFor(
  input: ToGoReadings,
  primary: FocalSelection | null,
): string | undefined {
  if (
    input.tasksReady &&
    input.openTasks.length === 0 &&
    input.completedTasks.length === 0
  ) {
    return "No open or completed tasks in this inventory.";
  }
  if (!input.tasksReady && input.tasksError) {
    return "Task inventory unavailable.";
  }
  if (!input.tasksReady && !primary) {
    return "Loading task inventory…";
  }
  return undefined;
}
