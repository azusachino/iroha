import type { MetricSeriesResponse } from "@iroha/shared/components/metric-series";

import { IROHA_TIMEZONE } from "../config";
import { getJSON, setTimezone, type RequestOptions } from "./http";

export interface BriefingSection<T = unknown> {
  key: string;
  schema: string;
  state: "ready" | "empty" | "unavailable";
  status: {
    availability: "supported" | "unsupported" | "disabled";
    collection: "unknown" | "partial" | "covered" | "covered_empty";
    operation: "fetching" | "importing" | "idle" | "failed";
    freshness: "within_cadence" | "overdue" | "not_scheduled" | "unknown";
  };
  data: T;
}

export interface BriefingResponse {
  date: string;
  previous_date: string;
  next_date: string;
  sections: BriefingSection[];
}

export interface MetricDimension {
  id: string;
  label: string;
  values: string[];
  required: boolean;
  expand_by_default: boolean;
}

export interface MetricDefinition {
  id: string;
  domain: string;
  label: string;
  description: string;
  kind: "canonical" | "derived";
  value_type: string;
  unit: string;
  short_unit: string;
  supported_grains: ("day" | "month" | "year")[];
  dimensions: MetricDimension[];
  reducer: string;
  rollup: "sum" | "average" | "count";
  aggregation_version: string;
  coverage_kind: string;
  semantic_color_token: string;
  preferred_view: string;
}

export interface MetricCatalogResponse {
  schema: "metric-catalog.v1";
  metrics: MetricDefinition[];
}

export interface MetricDefinitionResponse {
  schema: "metric-catalog.v1";
  metric: MetricDefinition;
}

export function getMetricCatalog(
  fetchFn: typeof fetch = fetch,
): Promise<MetricCatalogResponse> {
  return getJSON<MetricCatalogResponse>("/api/v1/metrics", fetchFn);
}

export function getMetricDefinition(
  metricId: string,
  fetchFn: typeof fetch = fetch,
): Promise<MetricDefinitionResponse> {
  return getJSON<MetricDefinitionResponse>(
    `/api/v1/metrics/${encodeURIComponent(metricId)}`,
    fetchFn,
  );
}

export interface MetricSeriesParams {
  from: string;
  to: string;
  grain: "day" | "month" | "year";
  timezone?: string;
  dimensions?: string[];
}

export function getMetricSeries(
  metricId: string,
  params: MetricSeriesParams,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<MetricSeriesResponse> {
  const query = new URLSearchParams({
    from: params.from,
    to: params.to,
    grain: params.grain,
  });
  setTimezone(query, params.timezone ?? IROHA_TIMEZONE);
  for (const dimension of params.dimensions ?? []) {
    query.append("dimension", dimension);
  }
  return getJSON<MetricSeriesResponse>(
    `/api/v1/metrics/${encodeURIComponent(metricId)}/series?${query.toString()}`,
    fetchFnOrOptions,
  );
}

export function getBriefing(
  date: string,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<BriefingResponse> {
  const query = new URLSearchParams({ date });
  setTimezone(query);
  return getJSON<BriefingResponse>(
    `/api/v1/briefing?${query.toString()}`,
    fetchFnOrOptions,
  );
}
