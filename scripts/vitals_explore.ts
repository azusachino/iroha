#!/usr/bin/env bun
/**
 * Exploratory analysis of Apple Health body & vitals data (throwaway, pre-schema).
 *
 * Streams the body/vitals quantity records out of an Apple Health export zip and,
 * per metric, prints cardinality (records, distinct days, readings-per-day), value
 * sanity (min/mean/max), and date range. The point is to decide the per-metric
 * DAILY AGGREGATION (avg vs min vs max vs last) before the Go parser folds these
 * into tb_daily_metrics -- unlike daily-activity's cumulative sum+source-dedup,
 * vitals are point readings that need a per-metric reducer.
 *
 * Nothing here is canonical; the Go parser re-derives from raw evidence.
 *
 * Usage: bun scripts/vitals_explore.ts <export.zip>
 */

import { attrs, exportLines } from "./apple_export.ts";

// HK quantity type -> (our metric slug, canonical unit). Grouped by expected
// cardinality so the output makes the aggregation decision obvious.
const VITALS: Record<string, [string, string]> = {
  HKQuantityTypeIdentifierRestingHeartRate: ["resting_hr", "count/min"],
  HKQuantityTypeIdentifierWalkingHeartRateAverage: ["walking_hr_avg", "count/min"],
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: ["hrv_sdnn", "ms"],
  HKQuantityTypeIdentifierVO2Max: ["vo2max", "ml/kg/min"],
  HKQuantityTypeIdentifierBodyMass: ["body_mass_kg", "kg"],
  HKQuantityTypeIdentifierBodyFatPercentage: ["body_fat_pct", "%"],
  HKQuantityTypeIdentifierLeanBodyMass: ["lean_body_mass_kg", "kg"],
  HKQuantityTypeIdentifierOxygenSaturation: ["spo2", "%"],
  HKQuantityTypeIdentifierRespiratoryRate: ["respiratory_rate", "count/min"],
  HKQuantityTypeIdentifierBloodPressureSystolic: ["bp_systolic", "mmHg"],
  HKQuantityTypeIdentifierBloodPressureDiastolic: ["bp_diastolic", "mmHg"],
};

const TYPE_RE = new RegExp(
  `type="(HKQuantityTypeIdentifier(?:${Object.keys(VITALS)
    .map((type) => type.replace("HKQuantityTypeIdentifier", ""))
    .join("|")}))"`,
);

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function pad(value: string, width: number, right = false): string {
  return right ? value.padStart(width) : value.padEnd(width);
}

export async function explore(zipPath: string): Promise<void> {
  const values = new Map<string, number[]>();
  const perDay = new Map<string, Map<string, number>>();
  const dates = new Map<string, string[]>();

  for await (const line of exportLines(zipPath)) {
    if (!line.includes("HKQuantityTypeIdentifier")) {
      continue;
    }
    const match = TYPE_RE.exec(line);
    if (!match) {
      continue;
    }
    const [slug] = VITALS[match[1]];
    const value = Number.parseFloat(attrs(line).get("value") ?? "");
    if (!Number.isFinite(value)) {
      continue;
    }
    const day = (attrs(line).get("startDate") ?? "").slice(0, 10);
    if (!day) {
      continue;
    }
    values.set(slug, [...(values.get(slug) ?? []), value]);
    const days = perDay.get(slug) ?? new Map<string, number>();
    days.set(day, (days.get(day) ?? 0) + 1);
    perDay.set(slug, days);
    dates.set(slug, [...(dates.get(slug) ?? []), day]);
  }

  console.log(
    pad("metric", 18) + pad("unit", 11) + pad("records", 9, true) + pad("days", 7, true) +
      pad("rd/day", 8, true) + pad("max/day", 8, true) + pad("min", 9, true) +
      pad("mean", 9, true) + pad("max", 9, true) + "  range",
  );
  for (const [, [slug, unit]] of Object.entries(VITALS)) {
    const readings = values.get(slug);
    if (!readings || readings.length === 0) {
      console.log(pad(slug, 18) + pad(unit, 11) + pad("0", 9, true) + "  (none found)");
      continue;
    }
    const counts = [...(perDay.get(slug) as Map<string, number>).values()];
    const sortedDates = [...(dates.get(slug) as string[])].sort();
    console.log(
      pad(slug, 18) + pad(unit, 11) + pad(String(readings.length), 9, true) +
        pad(String(counts.length), 7, true) + pad(mean(counts).toFixed(1), 8, true) +
        pad(String(Math.max(...counts)), 8, true) +
        pad(Math.min(...readings).toFixed(2), 9, true) +
        pad(mean(readings).toFixed(2), 9, true) +
        pad(Math.max(...readings).toFixed(2), 9, true) +
        `  ${sortedDates[0]}..${sortedDates.at(-1)}`,
    );
  }

  console.log(
    "\nAggregation hint: rd/day~1 -> take the value; rd/day>1 -> pick a daily" +
      " reducer (avg for hrv/respiratory, min/overnight for spo2, last/avg for bp);" +
      " sparse days (days << export span) just yield fewer tb_daily_metrics rows.",
  );
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const [zipPath] = argv;
  if (!zipPath) {
    console.error("usage: bun scripts/vitals_explore.ts <export.zip>");
    return 2;
  }
  await explore(zipPath);
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
