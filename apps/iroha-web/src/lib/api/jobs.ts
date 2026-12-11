import { getJSON, mutateJSON } from "./http";

export interface Job {
  id: string;
  kind: string;
  status: "queued" | "running" | "completed" | "failed" | "canceled";
  attempts: number;
  max_attempts: number;
  run_after: string;
  error_message?: string;
  started_at?: string;
  finished_at?: string;
  created_at: string;
  updated_at: string;
}

export function listJobs(
  params: { status?: Job["status"]; kind?: string; limit?: number } = {},
  fetchFn: typeof fetch = fetch,
): Promise<Job[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.kind) query.set("kind", params.kind);
  if (params.limit != null) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Job[]>(`/api/v1/jobs${suffix}`, fetchFn);
}

export function getJob(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<Job> {
  return getJSON<Job>(`/api/v1/jobs/${encodeURIComponent(id)}`, fetchFn);
}

export function triggerAction(
  action: "media-sync-anilist" | "media-sync-bangumi" | "media-bridge-refresh",
  fetchFn: typeof fetch = fetch,
): Promise<Job> {
  return mutateJSON<Job>(`/api/v1/actions/${action}`, "POST", {}, fetchFn);
}
export function retryJob(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<Job> {
  return mutateJSON(
    `/api/v1/jobs/${encodeURIComponent(id)}/retry`,
    "POST",
    undefined,
    fetchFn,
  );
}

export function cancelJob(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return mutateJSON(
    `/api/v1/jobs/${encodeURIComponent(id)}/cancel`,
    "POST",
    undefined,
    fetchFn,
  );
}
