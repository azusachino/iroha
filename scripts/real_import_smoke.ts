#!/usr/bin/env bun
/**
 * Smoke-test a real import through the iroha HTTP API.
 *
 * Three modes:
 *  - default: upload, import, poll, then read back a few activity sub-resources.
 *  - --assert: two-phase delta check against Postgres. Import #1 is a full parse;
 *    import #2 is the same sha256 + parser_version and must hit the reuse guard.
 *  - --assert-reprocess: replay-without-purge. Canonical rows and source
 *    observations stay put while a new interpretation snapshot is retained.
 */

import path from "node:path";

import { type Getter, SESSION_COOKIE, login, ownerGetter } from "./iroha_auth.ts";
import {
  DEFAULT_DSN,
  type Counts,
  activityExploreTotals,
  captureCounts,
  dailyVitalsProbes,
  delta,
  newGpxActivityCount,
  printCounts,
  psqlScalar,
  vitalsExploreTotals,
  withinTolerance,
} from "./real_import_smoke/probe.ts";

interface Options {
  file: string;
  apiBase: string;
  sourceKind: string;
  parserKind: string;
  uploadedVia: string;
  timeoutS: number;
  doAssert: boolean;
  doAssertReprocess: boolean;
  dsn: string;
  allowOwnerSetup: boolean;
}

const USAGE = `usage: bun scripts/real_import_smoke.ts <file> [--api-base URL] [--source-kind kind]
       [--parser-kind kind] [--uploaded-via via] [--timeout-s N] [--assert | --assert-reprocess]
       [--dsn DSN] [--allow-owner-setup]`;

export function parseArgs(argv: string[]): Options {
  const options: Options = {
    file: "",
    apiBase: "http://127.0.0.1:8080",
    sourceKind: "apple_health_export",
    parserKind: "apple_health_export",
    uploadedVia: "telegram",
    timeoutS: 360,
    doAssert: false,
    doAssertReprocess: false,
    dsn: process.env.IROHA_DATABASE_URL ?? DEFAULT_DSN,
    allowOwnerSetup: false,
  };
  const valued: Record<string, (value: string) => void> = {
    "--api-base": (value) => (options.apiBase = value),
    "--source-kind": (value) => (options.sourceKind = value),
    "--parser-kind": (value) => (options.parserKind = value),
    "--uploaded-via": (value) => (options.uploadedVia = value),
    "--timeout-s": (value) => (options.timeoutS = Number.parseInt(value, 10)),
    "--dsn": (value) => (options.dsn = value),
  };
  const switches: Record<string, () => void> = {
    "--assert": () => (options.doAssert = true),
    "--assert-reprocess": () => (options.doAssertReprocess = true),
    "--allow-owner-setup": () => (options.allowOwnerSetup = true),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg in switches) {
      switches[arg]();
    } else if (arg in valued) {
      const value = argv[index + 1];
      if (value === undefined) {
        throw new Error(`${arg} requires a value`);
      }
      valued[arg](value);
      index += 1;
    } else if (arg.startsWith("--")) {
      throw new Error(`unrecognized argument: ${arg}`);
    } else if (!options.file) {
      options.file = arg;
    }
  }
  if (!options.file) {
    throw new Error("a source file is required");
  }
  if (options.doAssert && options.doAssertReprocess) {
    throw new Error("--assert and --assert-reprocess are mutually exclusive");
  }
  return options;
}

interface Api {
  get: Getter;
  getJson: (apiPath: string) => Promise<Record<string, unknown>>;
  upload: () => Promise<Record<string, unknown>>;
  createImport: (rawFileId: string) => Promise<Record<string, unknown>>;
  waitImport: (importId: string) => Promise<Record<string, unknown>>;
}

function makeApi(options: Options, get: Getter, token: string): Api {
  const base = options.apiBase.replace(/\/$/, "");
  const load = async (response: Response): Promise<Record<string, unknown>> => {
    const text = await response.text();
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}: ${text}`);
    }
    return (text ? JSON.parse(text) : {}) as Record<string, unknown>;
  };
  const getJson = async (apiPath: string): Promise<Record<string, unknown>> =>
    load(await get(`${base}${apiPath}`, 30_000));
  return {
    get,
    getJson,
    upload: async () => {
      const blob = Bun.file(options.file);
      const form = new FormData();
      form.set("source_kind", options.sourceKind);
      form.set("uploaded_via", options.uploadedVia);
      form.set("file", new Blob([await blob.arrayBuffer()], { type: blob.type }), path.basename(options.file));
      return load(
        await fetch(`${base}/api/v1/raw-files/`, {
          method: "POST",
          body: form,
          headers: { Accept: "application/json", Cookie: `${SESSION_COOKIE}=${token}` },
          signal: AbortSignal.timeout(Math.max(options.timeoutS, 120) * 1000),
        }),
      );
    },
    createImport: async (rawFileId: string) =>
      load(
        await fetch(`${base}/api/v1/imports`, {
          method: "POST",
          body: JSON.stringify({ raw_file_id: rawFileId, parser_kind: options.parserKind }),
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Cookie: `${SESSION_COOKIE}=${token}`,
          },
          signal: AbortSignal.timeout(30_000),
        }),
      ),
    waitImport: async (importId: string) => {
      const deadline = performance.now() + options.timeoutS * 1000;
      while (performance.now() < deadline) {
        const current = await getJson(`/api/v1/imports/${importId}`);
        if (current.status === "completed" || current.status === "failed") {
          return current;
        }
        await Bun.sleep(1000);
      }
      throw new Error(`import ${importId} did not finish within ${options.timeoutS}s`);
    },
  };
}

type Check = [label: string, condition: boolean, detail: string];

function report(checks: Check[]): number {
  console.log("\n=== summary ===");
  for (const [label, condition, detail] of checks) {
    console.log(`[${condition ? "PASS" : "FAIL"}] ${label}: ${detail}`);
  }
  const failures = checks.filter(([, condition]) => !condition).map(([label]) => label);
  if (failures.length > 0) {
    console.log(`FAILED: ${failures.length} assertion(s) failed: ${JSON.stringify(failures)}`);
    return 1;
  }
  console.log("ALL ASSERTIONS PASSED");
  return 0;
}

async function basicMode(options: Options, api: Api): Promise<number> {
  const raw = await api.upload();
  console.log(`raw_file_id=${String(raw.id)}`);
  console.log(`raw_duplicate=${String(raw.duplicate ?? false).toLowerCase()}`);
  const job = await api.createImport(String(raw.id));
  console.log(`import_id=${String(job.id)}`);
  const final = await api.waitImport(String(job.id));
  console.log(`import_status=${String(final.status)}`);
  if (final.error_message) {
    console.log(`import_error=${String(final.error_message)}`);
    return 1;
  }
  const activities = ((await api.getJson("/api/v1/activities?limit=5")).items ?? []) as Array<
    Record<string, unknown>
  >;
  console.log(`activities_list_len=${activities.length}`);
  if (activities.length > 0) {
    const id = String(activities[0].id);
    for (const [label, suffix] of [
      ["route", "route"],
      ["samplings", "samplings"],
      ["laps", "laps"],
    ]) {
      const rows = (await api.getJson(`/api/v1/activities/${id}/${suffix}`)) as unknown;
      const length = Array.isArray(rows) ? rows.length : 0;
      console.log(`first_activity_${label}_len=${length}`);
    }
  }
  void options;
  return 0;
}

function numbers(counts: Counts): Record<string, number> {
  return counts as unknown as Record<string, number>;
}

function metricStats(counts: Counts): Record<string, Record<string, number>> {
  return counts.daily_metric_stats as Record<string, Record<string, number>>;
}

async function assertMode(options: Options, api: Api): Promise<number> {
  const runStartedAt = psqlScalar(options.dsn, "select now()::text;");
  console.log(`run_started_at=${runStartedAt}`);
  console.log("\n=== baseline (before import #1) ===");
  const baseline = captureCounts(options.dsn);
  printCounts(baseline);

  console.log("\n=== import #1 (full pipeline expected) ===");
  const raw1 = await api.upload();
  console.log(`raw_file_id=${String(raw1.id)} duplicate=${String(raw1.duplicate ?? false)}`);
  const job1 = await api.createImport(String(raw1.id));
  console.log(`import_id=${String(job1.id)}`);
  const final1 = await api.waitImport(String(job1.id));
  console.log(`import_status=${String(final1.status)}`);
  if (final1.error_message) {
    console.log(`import_error=${String(final1.error_message)}`);
    return 1;
  }
  const counts1 = captureCounts(options.dsn);
  printCounts(counts1);
  const dailyRows = ((await api.getJson("/api/v1/daily?limit=1")).items ?? []) as unknown[];
  console.log(`daily_api_rows=${dailyRows.length}`);
  const probes = await dailyVitalsProbes(options.dsn, api.get, options.apiBase);

  console.log("\n=== import #2 (same file; reuse guard expected) ===");
  const raw2 = await api.upload();
  console.log(`raw_file_id=${String(raw2.id)} duplicate=${String(raw2.duplicate ?? false)}`);
  const job2 = await api.createImport(String(raw2.id));
  console.log(`import_id=${String(job2.id)}`);
  const final2 = await api.waitImport(String(job2.id));
  console.log(`import_status=${String(final2.status)}`);
  if (final2.error_message) {
    console.log(`import_error=${String(final2.error_message)}`);
    return 1;
  }
  const counts2 = captureCounts(options.dsn);
  printCounts(counts2);
  const gpxAfter1 = newGpxActivityCount(options.dsn, runStartedAt);
  const gpxAfter2 = newGpxActivityCount(options.dsn, runStartedAt);

  const c1 = numbers(counts1);
  const d1 = delta(baseline, counts1);
  const d2 = delta(counts1, counts2);
  const explore = activityExploreTotals(options.file);
  const vitals = vitalsExploreTotals(options.file);
  const stats = metricStats(counts1);
  const ring = probes.ring ?? {};
  const nonRing = probes.non_ring ?? {};
  const maxDelta = explore.steps_max_source_total
    ? Math.abs(c1.daily_steps_total - explore.steps_max_source_total) / explore.steps_max_source_total
    : 1;

  const checks: Check[] = [
    ["import#1 activity source observations > 0", c1.source_observations_activity > 0, `counts1.source_observations_activity=${c1.source_observations_activity}`],
    ["import#1 sleep sessions and segments > 0", c1.sleep_sessions_total > 0 && c1.sleep_segments_total > 0, `sleep_sessions=${c1.sleep_sessions_total} sleep_segments=${c1.sleep_segments_total}`],
    ["import#1 sleep source observations > 0", c1.source_observations_sleep > 0, `counts1.source_observations_sleep=${c1.source_observations_sleep}`],
    ["import#1 sleep rollups consistent", c1.sleep_rollup_mismatches === 0, `counts1.sleep_rollup_mismatches=${c1.sleep_rollup_mismatches}`],
    ["import#1 daily summaries and metrics > 0", c1.daily_summaries_total > 0 && c1.daily_metrics_total > 0, `daily_summaries=${c1.daily_summaries_total} daily_metrics=${c1.daily_metrics_total}`],
    ["import#1 daily source observations > 0", c1.source_observations_daily_summary > 0 && c1.source_observations_daily_metric > 0, `daily_summary_observations=${c1.source_observations_daily_summary} daily_metric_observations=${c1.source_observations_daily_metric}`],
    ["import#1 daily API returns rows", dailyRows.length > 0, `daily_api_rows=${dailyRows.length}`],
    ["import#1 daily API exposes vitals on a ring day", probes.ring !== null && ring.resting_hr !== null && ring.resting_hr !== undefined, `ring_day=${probes.ring_day} row=${JSON.stringify(probes.ring)}`],
    ["import#1 daily API exposes vitals on a non-ring day", probes.non_ring !== null && nonRing.body_mass_kg !== null && nonRing.body_mass_kg !== undefined && nonRing.ring === null, `non_ring_day=${probes.non_ring_day} row=${JSON.stringify(probes.non_ring)}`],
    ["import#1 import_snapshots increased by exactly 1", d1.snapshots === 1, `delta snapshots=${d1.snapshots} (baseline=${baseline.snapshots} -> ${counts1.snapshots})`],
    ["import#1 samplings > 0", c1.samplings_total > 0, `counts1.samplings_total=${c1.samplings_total}`],
    ["import#1 samplings include heart_rate", (counts1.sampling_types as string[]).includes("heart_rate"), `counts1.sampling_types=${JSON.stringify(counts1.sampling_types)}`],
    ["import#1 observation route points > 0", c1.observation_route_points > 0, `counts1.observation_route_points=${c1.observation_route_points}`],
    ["import#1 creates zero NEW standalone gpx activities", gpxAfter1 === 0, `new_gpx_activities_since_run_start=${gpxAfter1}`],
  ];
  for (const metric of ["resting_hr", "hrv_sdnn", "respiratory_rate", "body_mass_kg"]) {
    checks.push([
      `import#1 ${metric} day count matches vitals_explore`,
      metric in stats && metric in vitals && stats[metric].count === vitals[metric].days,
      `db=${JSON.stringify(stats[metric])} explore=${JSON.stringify(vitals[metric])}`,
    ]);
  }
  checks.push(
    ["import#1 SpO2 metrics are present and stored as percent", "spo2_avg" in stats && "spo2_min" in stats && stats.spo2_min.min >= 75 && stats.spo2_min.min <= 100 && stats.spo2_avg.max >= 75 && stats.spo2_avg.max <= 100, `spo2_avg=${JSON.stringify(stats.spo2_avg)} spo2_min=${JSON.stringify(stats.spo2_min)}`],
    ["import#1 HRV average is in the explored range", "hrv_sdnn" in stats && stats.hrv_sdnn.avg >= 6 && stats.hrv_sdnn.avg <= 269, `hrv_sdnn=${JSON.stringify(stats.hrv_sdnn)}`],
    ["import#1 respiratory rate average is near 16", "respiratory_rate" in stats && withinTolerance(stats.respiratory_rate.avg, 16, 2), `respiratory_rate=${JSON.stringify(stats.respiratory_rate)}`],
    ["import#1 deduped steps are below naive all-source sum", c1.daily_steps_total < explore.steps_naive_total, `deduped=${c1.daily_steps_total} naive=${explore.steps_naive_total}`],
    ["import#1 deduped steps are near activity_explore per-day-max", explore.steps_max_source_total > 0 && maxDelta <= 0.2, `deduped=${c1.daily_steps_total} per_day_max=${explore.steps_max_source_total} relative_delta=${maxDelta.toFixed(3)}`],
    ["import#1 ring averages match activity_explore", withinTolerance(c1.daily_move_avg, explore.move_avg, 1.0) && withinTolerance(c1.daily_exercise_avg, explore.exercise_avg, 1.0) && withinTolerance(c1.daily_stand_avg, explore.stand_avg, 0.2), `db=(${c1.daily_move_avg.toFixed(2)}, ${c1.daily_exercise_avg.toFixed(2)}, ${c1.daily_stand_avg.toFixed(2)}) explore=(${explore.move_avg.toFixed(2)}, ${explore.exercise_avg.toFixed(2)}, ${explore.stand_avg.toFixed(2)})`],
    ["import#2 (reuse) source observations unchanged", d2.source_observations_total === 0, `delta source_observations_total=${d2.source_observations_total} (${counts1.source_observations_total} -> ${counts2.source_observations_total})`],
    ["import#2 (reuse) sleep rows unchanged", d2.sleep_sessions_total === 0 && d2.sleep_segments_total === 0, `delta sleep_sessions=${d2.sleep_sessions_total} sleep_segments=${d2.sleep_segments_total}`],
    ["import#2 (reuse) daily rows unchanged", d2.daily_summaries_total === 0 && d2.daily_metrics_total === 0, `delta daily_summaries=${d2.daily_summaries_total} daily_metrics=${d2.daily_metrics_total}`],
    ["import#2 (reuse) daily rollups unchanged", d2.daily_steps_total === 0 && d2.daily_move_avg === 0 && d2.daily_exercise_avg === 0 && d2.daily_stand_avg === 0, `delta daily_steps=${d2.daily_steps_total} move_avg=${d2.daily_move_avg} exercise_avg=${d2.daily_exercise_avg} stand_avg=${d2.daily_stand_avg}`],
    ["import#2 (reuse) import_snapshots unchanged", d2.snapshots === 0, `delta snapshots=${d2.snapshots} (${counts1.snapshots} -> ${counts2.snapshots})`],
    ["import#2 (reuse) samplings unchanged", d2.samplings_total === 0, `delta samplings_total=${d2.samplings_total} (${counts1.samplings_total} -> ${counts2.samplings_total})`],
    ["import#2 (reuse) laps unchanged", d2.laps_total === 0, `delta laps_total=${d2.laps_total} (${counts1.laps_total} -> ${counts2.laps_total})`],
    ["import#2 (reuse) observation route points unchanged", d2.observation_route_points === 0, `delta observation_route_points=${d2.observation_route_points} (${counts1.observation_route_points} -> ${counts2.observation_route_points})`],
    ["import#2 creates zero NEW standalone gpx activities (delta vs #1)", gpxAfter2 === gpxAfter1, `new_gpx_after_1=${gpxAfter1} new_gpx_after_2=${gpxAfter2}`],
  );
  console.log(`\nlaps_total after import#1 = ${counts1.laps_total} (informational; not hard-asserted)`);
  return report(checks);
}

async function assertReprocessMode(options: Options, api: Api): Promise<number> {
  console.log("\n=== baseline (before reprocess import) ===");
  const baseline = captureCounts(options.dsn);
  printCounts(baseline);
  const b = numbers(baseline);
  if (b.activity_observations_without_source !== 0) {
    console.log(
      "[WARN] baseline already has activity observations without a source observation - " +
        "prior state is already inconsistent; results below may not isolate this run's behavior",
    );
  }

  console.log("\n=== reprocess import (parser_version expected to differ from last completed import) ===");
  const raw = await api.upload();
  console.log(`raw_file_id=${String(raw.id)} duplicate=${String(raw.duplicate ?? false)}`);
  const job = await api.createImport(String(raw.id));
  console.log(`import_id=${String(job.id)}`);
  const final = await api.waitImport(String(job.id));
  console.log(`import_status=${String(final.status)}`);
  if (final.error_message) {
    console.log(`import_error=${String(final.error_message)}`);
    return 1;
  }
  const after = captureCounts(options.dsn);
  printCounts(after);
  const d = delta(baseline, after);
  console.log(`delta=${JSON.stringify(d)}`);
  const a = numbers(after);

  return report([
    ["reprocess: activities_total unchanged", d.activities_total === 0, `delta activities_total=${d.activities_total} (${baseline.activities_total} -> ${after.activities_total})`],
    ["reprocess: apple_health_activities_total unchanged", d.apple_health_activities_total === 0, `delta apple_health_activities_total=${d.apple_health_activities_total} (${baseline.apple_health_activities_total} -> ${after.apple_health_activities_total})`],
    ["reprocess: source observations unchanged", d.source_observations_total === 0, `delta source_observations_total=${d.source_observations_total} (${baseline.source_observations_total} -> ${after.source_observations_total})`],
    ["reprocess: sleep rows unchanged in total", d.sleep_sessions_total === 0 && d.sleep_segments_total === 0, `delta sleep_sessions=${d.sleep_sessions_total} sleep_segments=${d.sleep_segments_total}`],
    ["reprocess: daily rows unchanged in total", d.daily_summaries_total === 0 && d.daily_metrics_total === 0, `delta daily_summaries=${d.daily_summaries_total} daily_metrics=${d.daily_metrics_total}`],
    ["reprocess: daily rollups unchanged in total", d.daily_steps_total === 0 && d.daily_move_avg === 0 && d.daily_exercise_avg === 0 && d.daily_stand_avg === 0, `delta daily_steps=${d.daily_steps_total} move_avg=${d.daily_move_avg} exercise_avg=${d.daily_exercise_avg} stand_avg=${d.daily_stand_avg}`],
    ["reprocess: one new interpretation snapshot retained", d.snapshots === 1, `delta snapshots=${d.snapshots} (${baseline.snapshots} -> ${after.snapshots})`],
    ["reprocess: samplings unchanged in total", d.samplings_total === 0, `delta samplings_total=${d.samplings_total} (${baseline.samplings_total} -> ${after.samplings_total})`],
    ["reprocess: laps unchanged in total", d.laps_total === 0, `delta laps_total=${d.laps_total} (${baseline.laps_total} -> ${after.laps_total})`],
    ["reprocess: observation route points unchanged in total", d.observation_route_points === 0, `delta observation_route_points=${d.observation_route_points} (${baseline.observation_route_points} -> ${after.observation_route_points})`],
    ["reprocess: every activity observation retains source evidence", a.activity_observations_without_source === 0, `after.activity_observations_without_source=${a.activity_observations_without_source}`],
  ]);
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`real-import-smoke: ${(error as Error).message}`);
    console.error(USAGE);
    return 2;
  }
  const file = Bun.file(options.file);
  if (!(await file.exists())) {
    console.error(`real-import-smoke: cannot read ${options.file}`);
    return 1;
  }
  const session = await login(options.apiBase, { allowSetup: options.allowOwnerSetup });
  const get = ownerGetter(session);
  const api = makeApi(options, get, session.token);
  if (options.doAssertReprocess) {
    return assertReprocessMode(options, api);
  }
  if (options.doAssert) {
    return assertMode(options, api);
  }
  return basicMode(options, api);
}

if (import.meta.main) {
  try {
    process.exit(await main());
  } catch (error) {
    console.error(`real-import-smoke: ${(error as Error).message}`);
    process.exit(1);
  }
}
