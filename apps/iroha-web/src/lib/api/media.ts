import type {
  MediaAggregates,
  MediaChangePage,
  MediaDetail,
  MediaEvent,
  MediaEventInput,
  MediaEventPage,
  MediaRow,
} from "@iroha/shared/domain/media";

import {
  getJSON,
  mutateJSON,
  setTimezone,
  type Page,
  type RequestOptions,
} from "./http";

export interface ListMediaParams {
  status?: string;
  media_type?: string;
  family?: string;
  completed_year?: number;
  limit?: number;
  cursor?: string;
}

export interface ListMediaEventsParams {
  date?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export interface ListMediaChangesParams extends ListMediaEventsParams {}
export function listMedia(
  params: ListMediaParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Page<MediaRow>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.media_type) query.set("media_type", params.media_type);
  if (params.family) query.set("family", params.family);
  if (params.completed_year != null)
    query.set("completed_year", String(params.completed_year));
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Page<MediaRow>>(`/api/v1/media${suffix}`, fetchFnOrOptions);
}

export function getMediaAggregates(
  params: Pick<
    ListMediaParams,
    "status" | "media_type" | "family" | "completed_year"
  > = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<MediaAggregates> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.media_type) query.set("media_type", params.media_type);
  if (params.family) query.set("family", params.family);
  if (params.completed_year != null)
    query.set("completed_year", String(params.completed_year));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<MediaAggregates>(
    `/api/v1/media/aggregates${suffix}`,
    fetchFnOrOptions,
  );
}

export function getMedia(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<MediaDetail> {
  return getJSON<MediaDetail>(
    `/api/v1/media/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export function listMediaEvents(
  params: ListMediaEventsParams = {},
  fetchFn: typeof fetch = fetch,
): Promise<MediaEventPage> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.date || params.from || params.to) setTimezone(query);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<MediaEventPage>(`/api/v1/media/events${suffix}`, fetchFn);
}

export function createMediaEvent(
  input: MediaEventInput,
  fetchFn: typeof fetch = fetch,
): Promise<MediaEvent> {
  return mutateJSON<MediaEvent>("/api/v1/media/events", "POST", input, fetchFn);
}

export function listMediaChanges(
  params: ListMediaChangesParams = {},
  fetchFn: typeof fetch = fetch,
): Promise<MediaChangePage> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.date || params.from || params.to) setTimezone(query);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<MediaChangePage>(`/api/v1/media/changes${suffix}`, fetchFn);
}
