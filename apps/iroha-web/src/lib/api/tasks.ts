import { getJSON, mutateJSON } from "./http";

export interface Task {
  id: string;
  title: string;
  notes?: string;
  status: "open" | "completed" | "canceled";
  due_date?: string;
  priority: number;
  source: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
}

export function listTasks(
  params: { status?: Task["status"]; due?: string; limit?: number } = {},
  fetchFn: typeof fetch = fetch,
): Promise<Task[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.due) query.set("due", params.due);
  if (params.limit != null) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Task[]>(`/api/v1/tasks${suffix}`, fetchFn);
}

export function createTask(
  input: {
    title: string;
    notes?: string;
    due_date?: string;
    priority?: number;
  },
  fetchFn: typeof fetch = fetch,
): Promise<Task> {
  return mutateJSON<Task>("/api/v1/tasks", "POST", input, fetchFn);
}

export function updateTask(
  id: string,
  status: "completed" | "canceled",
  fetchFn: typeof fetch = fetch,
): Promise<Task> {
  return mutateJSON<Task>(
    `/api/v1/tasks/${encodeURIComponent(id)}`,
    "PATCH",
    { status },
    fetchFn,
  );
}
