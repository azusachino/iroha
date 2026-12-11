/** API contract and performance assertions for the seeded release candidate. */

import { percentile, psqlScalar, round2 } from "./config.ts";

type Json = Record<string, unknown>;

type Evidence = Record<string, Json | number | string | null>;

async function load(response: Response): Promise<Json> {
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as Json;
}

export async function getJson(url: string): Promise<Json> {
  return load(await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) }));
}

export async function timedJson(url: string): Promise<{ body: Json; headers: Record<string, string>; elapsedMs: number }> {
  const started = performance.now();
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  const body = await load(response);
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return { body, headers, elapsedMs: performance.now() - started };
}

export async function postJson(url: string, payload: Json): Promise<Json> {
  return load(
    await fetch(url, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30_000),
    }),
  );
}

export async function getStatus(url: string): Promise<[number, Json]> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  return [response.status, await load(response)];
}

function record(value: unknown): Json {
  return (value === null || value === undefined ? {} : value) as Json;
}

function items(page: Json): Json[] {
  return (page.items ?? []) as Json[];
}

export async function assertApiContract(serverUrl: string): Promise<void> {
  const scope = "from=2026-08-01&to=2026-09-01";
  const firstPage = await getJson(`${serverUrl}/api/v1/expenses?limit=50&${scope}`);
  if (items(firstPage).length !== 50 || !firstPage.has_more) {
    throw new Error(`expense pagination boundary failed: ${JSON.stringify(firstPage)}`);
  }
  const cursor = encodeURIComponent(String(firstPage.next_cursor));
  const secondPage = await getJson(`${serverUrl}/api/v1/expenses?limit=50&${scope}&cursor=${cursor}`);
  if (items(secondPage).length === 0 || secondPage.has_more) {
    throw new Error(`expense cursor page failed: ${JSON.stringify(secondPage)}`);
  }
  const allExpenses = items(await getJson(`${serverUrl}/api/v1/expenses?limit=100&${scope}`));
  const walked = items(firstPage).concat(items(secondPage)).map((item) => item.id);
  const allIds = allExpenses.map((item) => item.id);
  const currencies = new Set(allExpenses.map((item) => item.currency));
  if (
    allExpenses.length !== 56 ||
    new Set(walked).size !== walked.length ||
    new Set(walked).size !== new Set(allIds).size ||
    [...new Set(walked)].some((id) => !allIds.includes(id)) ||
    currencies.size !== 2 ||
    !currencies.has("JPY") ||
    !currencies.has("USD")
  ) {
    throw new Error(`expense multi-currency fixture failed: ${allExpenses.length}`);
  }
  if (allExpenses.some((item) => record(item.source).kind !== "release-candidate")) {
    throw new Error("expense source metadata was not preserved");
  }

  const report = await getJson(`${serverUrl}/api/v1/reports/monthly?month=2026-08`);
  if (record(report.period).timezone !== "Asia/Tokyo") {
    throw new Error(`report timezone default failed: ${JSON.stringify(report.period)}`);
  }
  const sections = record(report.sections);
  const expectations: Array<[string, string, number]> = [
    ["movement", "activity_count", 1],
    ["sleep", "session_count", 1],
    ["daily_health", "observed_days", 1],
    ["media", "completed_count", 1],
    ["expenses", "expense_count", 56],
  ];
  for (const [section, key, expected] of expectations) {
    const data = record(record(sections[section]).data);
    if (data[key] !== expected) {
      throw new Error(`${section} fixture failed: ${JSON.stringify(sections[section])}`);
    }
  }
  const emptyReport = await getJson(`${serverUrl}/api/v1/reports/monthly?month=2026-07`);
  for (const section of Object.values(record(emptyReport.sections))) {
    if (record(section).state !== "empty") {
      throw new Error(`empty report period was not empty: ${JSON.stringify(emptyReport.sections)}`);
    }
  }

  const steps = await getJson(
    `${serverUrl}/api/v1/metrics/health.steps/series?from=2026-08-01&to=2026-09-01&grain=day`,
  );
  const stepSeries = record((steps.series as Json[])[0]);
  const points = (stepSeries.points ?? []) as Json[];
  const stepPoint = points.find((point) => point.period === "2026-08-02");
  const coverage = record(stepSeries.coverage);
  if (
    stepPoint?.value !== 12345 ||
    stepPoint?.observed_days !== 1 ||
    coverage.expected_periods !== 31 ||
    coverage.observed_periods !== 1 ||
    coverage.observation_state !== "partial" ||
    coverage.collection_completeness !== "unknown" ||
    JSON.stringify(record(stepSeries.source).source_kinds) !== JSON.stringify(["release-candidate"])
  ) {
    throw new Error(`metric coverage/source fixture failed: ${JSON.stringify(stepSeries)}`);
  }
  const movement = await getJson(
    `${serverUrl}/api/v1/metrics/movement.distance_m/series` +
      "?from=2026-08-01&to=2026-09-01&grain=month&dimension=sport:run",
  );
  const movementSeries = record((movement.series as Json[])[0]);
  const movementPoint = record((movementSeries.points as Json[])[0]);
  if (movementPoint.value !== 8000) {
    throw new Error(`timezone-edge metric bucket failed: ${JSON.stringify(movement)}`);
  }
  const [status] = await getStatus(
    `${serverUrl}/api/v1/metrics/movement.distance_m/series` +
      "?from=2026-08-01&to=2026-09-01&grain=month&dimension=currency:JPY",
  );
  if (status !== 400) {
    throw new Error(`invalid metric request returned ${status}, want 400`);
  }
}

export async function performanceGate(serverUrl: string, container: string): Promise<void> {
  const urls: Record<string, string> = {
    metric_day: `${serverUrl}/api/v1/metrics/health.steps/series?from=2025-12-01&to=2026-01-01&grain=day`,
    metric_month: `${serverUrl}/api/v1/metrics/movement.distance_m/series?from=2025-12-01&to=2026-01-01&grain=month&dimension=sport:run`,
    metric_year: `${serverUrl}/api/v1/metrics/sleep.asleep_s/series?from=2016-01-01&to=2026-01-01&grain=year`,
    report_series: `${serverUrl}/api/v1/reports/monthly-series?end=2025-12&months=12`,
  };
  const measurements: Record<string, Json> = {};
  const cold: number[] = [];
  const hit: number[] = [];
  for (const [name, url] of Object.entries(urls)) {
    const first = await timedJson(url);
    if (!first.body.series && name.startsWith("metric_")) {
      throw new Error(`performance metric returned no series: ${name}`);
    }
    if (first.headers["x-iroha-cache"] !== "MISS") {
      throw new Error(`performance cold request was not a MISS: ${name} ${JSON.stringify(first.headers)}`);
    }
    const second = await timedJson(url);
    if (second.headers["x-iroha-cache"] !== "HIT") {
      throw new Error(`performance repeated request was not a HIT: ${name} ${JSON.stringify(second.headers)}`);
    }
    cold.push(first.elapsedMs);
    hit.push(second.elapsedMs);
    measurements[name] = {
      cold_ms: round2(first.elapsedMs),
      hit_ms: round2(second.elapsedMs),
      cold_cache: first.headers["x-iroha-cache"],
      hit_cache: second.headers["x-iroha-cache"],
    };
  }

  await postJson(`${serverUrl}/api/v1/expenses`, {
    occurred_on: "2025-12-28",
    currency: "JPY",
    amount_minor: 777,
    category: "food",
    merchant: "Performance gate mutation",
    source: { kind: "release-candidate-performance", ref: "gate-mutation" },
  });
  const invalidated = await timedJson(urls.metric_month);
  if (invalidated.headers["x-iroha-cache"] !== "MISS") {
    throw new Error(
      `performance request after canonical mutation was not a MISS: ${JSON.stringify(invalidated.headers)}`,
    );
  }

  const entryCount = psqlScalar(container, "select count(*) from tb_cache_entries");
  const minTtl = psqlScalar(
    container,
    "select coalesce(round(min(extract(epoch from expires_at - now())))::bigint, 0) from tb_cache_entries",
  );
  const queryStats = psqlScalar(
    container,
    "select coalesce(sum(calls), 0)::bigint || ',' || coalesce(round(sum(total_exec_time)::numeric, 2), 0) from pg_stat_statements where query like '%tb_%'",
  );
  const coldP95 = percentile(cold, 0.95);
  const evidence: Evidence = {
    requests: measurements,
    cold_p50_ms: round2(percentile(cold, 0.5)),
    cold_p95_ms: round2(coldP95),
    hit_p50_ms: round2(percentile(hit, 0.5)),
    mutation_miss_ms: round2(invalidated.elapsedMs),
    cache_entry_count: entryCount ? Number.parseInt(entryCount, 10) : null,
    cache_min_ttl_s: minTtl ? Number.parseInt(minTtl, 10) : null,
    postgres_query_stats: queryStats || "unavailable",
    durable_read_model_decision: coldP95 <= 500 ? "defer" : "investigate",
  };
  const sorted = Object.fromEntries(Object.entries(evidence).sort(([left], [right]) => (left < right ? -1 : 1)));
  console.log(`+ performance gate ${JSON.stringify(sorted)}`);
}
