/** Human-readable tables for the CLI's `--format table` output. */

import { CliError } from "./client.ts";

type Row = unknown[];

export function table(rows: Row[], headers: string[]): string {
  const values = rows.map((row) => row.map((value) => (value === null || value === undefined ? "" : String(value))));
  const widths = headers.map((header) => header.length);
  for (const row of values) {
    row.forEach((value, index) => {
      widths[index] = Math.max(widths[index], value.length);
    });
  }
  const lines = [headers.map((header, index) => header.padEnd(widths[index])).join("  ")];
  lines.push(widths.map((width) => "-".repeat(width)).join("  "));
  for (const row of values) {
    lines.push(row.map((value, index) => value.padEnd(widths[index])).join("  "));
  }
  return `${lines.join("\n")}\n`;
}

function record(value: unknown): Record<string, unknown> {
  return (value ?? {}) as Record<string, unknown>;
}

const EXPENSE_HEADERS = ["id", "occurred_on", "currency", "amount_minor", "category", "merchant"];

function expenseRow(value: Record<string, unknown>): Row {
  return [
    value.id,
    value.occurred_on,
    value.currency,
    value.amount_minor,
    value.category,
    value.merchant ?? "",
  ];
}

export function expenseTable(value: unknown): string {
  if (typeof value === "object" && value !== null && Array.isArray(record(value).items)) {
    const items = record(value).items as unknown[];
    return table(items.map((item) => expenseRow(record(item))), EXPENSE_HEADERS);
  }
  if (typeof value === "object" && value !== null) {
    return table([expenseRow(record(value))], EXPENSE_HEADERS);
  }
  throw new CliError("Iroha returned an unexpected expense response");
}

export function monthlyReportTable(value: unknown): string {
  const report = record(value);
  if (typeof report.period !== "object" || typeof report.sections !== "object" || value === null) {
    throw new CliError("Iroha returned an unexpected monthly report response");
  }
  const period = record(report.period);
  const rows: Row[] = [];
  for (const [name, raw] of Object.entries(record(report.sections))) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new CliError(`Iroha returned an invalid ${name} report section`);
    }
    const section = record(raw);
    const data = record(section.data);
    let summary = "";
    if (section.state === "empty" || section.data === null || section.data === undefined) {
      summary = "";
    } else if (name === "movement") {
      summary = `activities=${data.activity_count ?? ""} distance_m=${data.distance_m ?? ""}`;
    } else if (name === "sleep") {
      summary =
        `sessions=${data.session_count ?? ""} main=${data.main_sleep_count ?? ""} ` +
        `naps=${data.nap_count ?? ""}`;
    } else if (name === "daily_health") {
      summary =
        `observed_days=${data.observed_days ?? ""} ` +
        `metrics=${Array.isArray(data.metric_averages) ? data.metric_averages.length : 0}`;
    } else if (name === "media") {
      summary = `events=${data.event_count ?? ""} completed=${data.completed_count ?? ""}`;
    } else if (name === "expenses") {
      summary =
        `expenses=${data.expense_count ?? ""} ` +
        `currencies=${Array.isArray(data.totals_by_currency) ? data.totals_by_currency.length : 0}`;
    }
    rows.push([name, section.state ?? "", summary]);
  }
  return (
    `period: ${period.month ?? ""} (${period.timezone ?? ""})\n` +
    table(rows, ["section", "state", "summary"])
  );
}

export function metricTable(value: unknown): string {
  if (typeof value !== "object" || value === null) {
    throw new CliError("Iroha returned an unexpected metric response");
  }
  const metrics = Array.isArray(record(value).metrics)
    ? (record(value).metrics as unknown[])
    : [record(value).metric ?? {}];
  const rows = metrics
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => [item.id, item.label, item.unit, item.preferred_view]);
  return table(rows, ["id", "label", "unit", "view"]);
}

export function metricSeriesTable(value: unknown): string {
  if (typeof value !== "object" || value === null || typeof record(value).period !== "object") {
    throw new CliError("Iroha returned an unexpected metric series response");
  }
  const rows: Row[] = [];
  const series = Array.isArray(record(value).series) ? (record(value).series as unknown[]) : [];
  for (const raw of series) {
    if (typeof raw !== "object" || raw === null) {
      continue;
    }
    const item = record(raw);
    const dimensions = Object.entries(record(item.dimensions))
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, setting]) => `${key}=${String(setting)}`)
      .join(",");
    const points = Array.isArray(item.points) ? (item.points as unknown[]) : [];
    for (const rawPoint of points) {
      if (typeof rawPoint !== "object" || rawPoint === null) {
        continue;
      }
      const point = record(rawPoint);
      rows.push([
        dimensions,
        point.period,
        point.value_minor ?? point.value,
        point.observed_days,
      ]);
    }
  }
  const timezone = record(record(value).period).timezone ?? "";
  return (
    `metric: ${record(value).metric_id ?? ""} (${String(timezone)})\n` +
    table(rows, ["dimensions", "period", "value", "observed_days"])
  );
}

export function connectionTable(value: unknown): string {
  if (typeof value !== "object" || value === null || !Array.isArray(record(value).connections)) {
    throw new CliError("Iroha returned an unexpected connection response");
  }
  const rows: Row[] = [];
  for (const raw of record(value).connections as unknown[]) {
    if (typeof raw !== "object" || raw === null) {
      continue;
    }
    const item = record(raw);
    const actions = Array.isArray(item.next_actions) ? (item.next_actions as unknown[]) : [];
    const names = actions
      .filter((action): action is Record<string, unknown> => typeof action === "object" && action !== null)
      .map((action) => String(action.kind))
      .join(",");
    rows.push([item.provider, item.instance_key, item.operation, item.collection, names]);
  }
  return table(rows, ["provider", "instance", "operation", "collection", "next actions"]);
}
