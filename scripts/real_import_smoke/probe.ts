/** Postgres and HTTP probes behind the real-import smoke check. */

import path from "node:path";

import type { Getter } from "../iroha_auth.ts";

export const ROOT = path.resolve(import.meta.dir, "..", "..");
export const DEFAULT_DSN = "postgres://iroha:iroha_dev@127.0.0.1:5432/iroha?sslmode=disable";

/** Run a command with captured output; throw with its stderr on a non-zero exit. */
export function capture(cmd: string[], stdinFile?: string): string {
  // Resolve the program through the current PATH: Bun.spawnSync otherwise uses the
  // environment captured at startup, so a runtime PATH change would be ignored.
  const [program, ...args] = cmd;
  const resolved = Bun.which(program, { PATH: process.env.PATH ?? "" }) ?? program;
  const result = Bun.spawnSync([resolved, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    stdin: stdinFile ? Bun.file(stdinFile) : "ignore",
  });
  if (result.exitCode !== 0) {
    throw new Error(`${cmd.join(" ")} failed: ${result.stderr.toString().trim()}`);
  }
  return result.stdout.toString();
}

export function psqlScalar(dsn: string, sql: string): string {
  return capture(["psql", dsn, "-tA", "-c", sql]).trim();
}

export function psqlInt(dsn: string, sql: string): number {
  const value = psqlScalar(dsn, sql);
  return value ? Number.parseInt(value, 10) : 0;
}

export function psqlFloat(dsn: string, sql: string): number {
  const value = psqlScalar(dsn, sql);
  return value ? Number.parseFloat(value) : 0.0;
}

export function psqlRows(dsn: string, sql: string): string[][] {
  return capture(["psql", dsn, "-tA", "-F", "|", "-c", sql])
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split("|"));
}

export interface Counts {
  [key: string]: number | string[] | Record<string, Record<string, number>>;
}

export function captureCounts(dsn: string): Counts {
  const metricStats: Record<string, Record<string, number>> = {};
  for (const row of psqlRows(
    dsn,
    "select metric, count(*), min(value), avg(value), max(value) from tb_daily_metrics group by metric;",
  )) {
    metricStats[row[0]] = {
      count: Number.parseInt(row[1], 10),
      min: Number.parseFloat(row[2]),
      avg: Number.parseFloat(row[3]),
      max: Number.parseFloat(row[4]),
    };
  }
  return {
    activities_total: psqlInt(dsn, "select count(*) from tb_activities;"),
    apple_health_activities_total: psqlInt(
      dsn,
      `select count(*) from tb_activities a
       join tb_external_refs er on er.activity_id = a.id
       where er.provider = 'apple_health';`,
    ),
    activity_observations_without_source: psqlInt(
      dsn,
      `select count(*) from tb_activity_observations ao
       where not exists (select 1 from tb_source_observations so where so.id = ao.id);`,
    ),
    source_observations_total: psqlInt(dsn, "select count(*) from tb_source_observations;"),
    source_observations_activity: psqlInt(
      dsn,
      "select count(*) from tb_source_observations where source_kind = 'activity';",
    ),
    source_observations_sleep: psqlInt(
      dsn,
      "select count(*) from tb_source_observations where source_kind = 'sleep';",
    ),
    source_observations_daily_summary: psqlInt(
      dsn,
      "select count(*) from tb_source_observations where source_kind = 'daily_summary';",
    ),
    source_observations_daily_metric: psqlInt(
      dsn,
      "select count(*) from tb_source_observations where source_kind = 'daily_metric';",
    ),
    source_observations_by_kind: psqlRows(
      dsn,
      "select source_kind, count(*) from tb_source_observations group by source_kind order by source_kind;",
    ),
    snapshots: psqlInt(dsn, "select count(*) from tb_import_snapshots;"),
    samplings_total: psqlInt(dsn, "select count(*) from tb_activity_samplings;"),
    sampling_types: psqlRows(dsn, "select distinct sampling_type from tb_activity_samplings;").map(
      (row) => row[0],
    ),
    laps_total: psqlInt(dsn, "select count(*) from tb_activity_laps;"),
    observation_route_points: psqlInt(
      dsn,
      `select count(*) from tb_activity_observation_route_points rp
       join tb_activity_observations ao on ao.id = rp.activity_observation_id
       join tb_source_observations so on so.id = ao.id;`,
    ),
    sleep_sessions_total: psqlInt(dsn, "select count(*) from tb_sleep_sessions;"),
    sleep_segments_total: psqlInt(dsn, "select count(*) from tb_sleep_segments;"),
    daily_summaries_total: psqlInt(dsn, "select count(*) from tb_daily_summaries;"),
    daily_metrics_total: psqlInt(dsn, "select count(*) from tb_daily_metrics;"),
    daily_steps_total: psqlFloat(
      dsn,
      "select coalesce(sum(value) filter (where metric = 'steps'), 0) from tb_daily_metrics;",
    ),
    daily_move_avg: psqlFloat(dsn, "select coalesce(avg(move_kcal), 0) from tb_daily_summaries;"),
    daily_exercise_avg: psqlFloat(dsn, "select coalesce(avg(exercise_min), 0) from tb_daily_summaries;"),
    daily_stand_avg: psqlFloat(dsn, "select coalesce(avg(stand_hours), 0) from tb_daily_summaries;"),
    daily_metric_stats: metricStats,
    sleep_rollup_mismatches: psqlInt(
      dsn,
      `select count(*) from tb_sleep_sessions
       where abs(asleep_s - (core_s + deep_s + rem_s + unspecified_s)) > 60;`,
    ),
  };
}

export function newGpxActivityCount(dsn: string, sinceIso: string): number {
  return psqlInt(
    dsn,
    `select count(*) from tb_activities a
     join tb_external_refs er on er.activity_id = a.id
     where er.provider = 'gpx' and a.created_at >= '${sinceIso}'::timestamptz;`,
  );
}

export function delta(before: Counts, after: Counts): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(after)) {
    const previous = before[key];
    if (typeof value === "number" && typeof previous === "number") {
      out[key] = value - previous;
    }
  }
  return out;
}

export function printCounts(counts: Counts): void {
  for (const [key, value] of Object.entries(counts)) {
    console.log(`  ${key}=${JSON.stringify(value)}`);
  }
}

export function withinTolerance(value: number, expected: number, absolute: number): boolean {
  return Math.abs(value - expected) <= Math.max(absolute, Math.abs(expected) * 0.02);
}

export interface ExploreTotals {
  steps_naive_total: number;
  steps_max_source_total: number;
  move_avg: number;
  exercise_avg: number;
  stand_avg: number;
}

function numberFrom(output: string, pattern: RegExp): number {
  const match = pattern.exec(output);
  if (!match) {
    throw new Error(`activity_explore output missing ${pattern.source}`);
  }
  return Number.parseFloat(match[1]);
}

export function activityExploreTotals(file: string): ExploreTotals {
  const output = capture([
    process.execPath, path.join(ROOT, "scripts", "activity_explore.ts"), file, "--recent", "1",
  ]);
  const section = /=== steps ===([\s\S]*?)(?=\n===|$)/.exec(output);
  if (!section) {
    throw new Error("activity_explore output missing steps section");
  }
  const naive = /naive sum-all-sources total: ([0-9.]+)/.exec(section[1]);
  const maxSource = /per-day max-source total: ([0-9.]+)/.exec(section[1]);
  if (!naive || !maxSource) {
    throw new Error("activity_explore output missing step totals");
  }
  return {
    steps_naive_total: Number.parseFloat(naive[1]),
    steps_max_source_total: Number.parseFloat(maxSource[1]),
    move_avg: numberFrom(output, /avg move: ([0-9.]+) kcal/),
    exercise_avg: numberFrom(output, /avg exercise: ([0-9.]+) min/),
    stand_avg: numberFrom(output, /avg stand: ([0-9.]+) h/),
  };
}

export function parseVitalsExploreOutput(output: string): Record<string, Record<string, number>> {
  const totals: Record<string, Record<string, number>> = {};
  const rowPattern = /^(\S+)\s+\S+\s+(\d+)\s+(\d+)\s+[\d.]+\s+\d+\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/;
  for (const line of output.split("\n")) {
    const match = rowPattern.exec(line.trim());
    if (!match) {
      continue;
    }
    totals[match[1]] = {
      records: Number.parseFloat(match[2]),
      days: Number.parseFloat(match[3]),
      min: Number.parseFloat(match[4]),
      avg: Number.parseFloat(match[5]),
      max: Number.parseFloat(match[6]),
    };
  }
  if (Object.keys(totals).length === 0) {
    throw new Error("vitals_explore output contained no metric totals");
  }
  return totals;
}

export function vitalsExploreTotals(file: string): Record<string, Record<string, number>> {
  return parseVitalsExploreOutput(
    capture([process.execPath, path.join(ROOT, "scripts", "vitals_explore.ts"), file]),
  );
}

export interface Probes {
  ring_day: string;
  ring: Record<string, unknown> | null;
  non_ring_day: string;
  non_ring: Record<string, unknown> | null;
}

export async function dailyVitalsProbes(
  dsn: string,
  get: Getter,
  apiBase: string,
): Promise<Probes> {
  const ringDay = psqlScalar(
    dsn,
    `select min(s.day)::text from tb_daily_summaries s
     where exists (select 1 from tb_daily_metrics m where m.day = s.day and m.metric = 'resting_hr');`,
  );
  const nonRingDay = psqlScalar(
    dsn,
    `select min(m.day)::text from tb_daily_metrics m
     where m.metric = 'body_mass_kg'
       and not exists (select 1 from tb_daily_summaries s where s.day = m.day);`,
  );
  const rowFor = async (day: string): Promise<Record<string, unknown> | null> => {
    if (!day) {
      return null;
    }
    const next = new Date(`${day}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const response = await get(
      `${apiBase}/api/v1/daily?from=${day}&to=${next.toISOString().slice(0, 10)}&limit=1`,
    );
    const payload = (await response.json()) as { items: Array<Record<string, unknown>> };
    return payload.items[0] ?? null;
  };
  return {
    ring_day: ringDay,
    ring: await rowFor(ringDay),
    non_ring_day: nonRingDay,
    non_ring: await rowFor(nonRingDay),
  };
}
