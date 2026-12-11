#!/usr/bin/env bun
/**
 * Exploratory analysis of Apple Health daily-activity data (throwaway, pre-schema).
 *
 * Streams two shapes out of an Apple Health export zip and prints their real
 * shape BEFORE designing tb_daily_summaries:
 *
 * 1. <ActivitySummary> elements  -- one per day, Apple's already-aggregated rings.
 * 2. Daily cumulative <Record>s  -- StepCount / DistanceWalkingRunning /
 *    FlightsClimbed, which arrive as many small interval records per day AND are
 *    double-counted across sources (iPhone + Watch report the same steps).
 *
 * Nothing here is canonical; the Go parser re-derives these from raw evidence.
 *
 * Usage: bun scripts/activity_explore.ts <export.zip> [--recent 14]
 */

import { attrs, exportLines } from "./apple_export.ts";

const SUMMARY_RE = /<ActivitySummary /;
const RECORD_RE =
  /<Record type="HKQuantityTypeIdentifier(StepCount|DistanceWalkingRunning|FlightsClimbed)"/;

// HealthKit quantity type -> our daily-metric slug.
const DAILY: Record<string, string> = {
  StepCount: "steps",
  DistanceWalkingRunning: "distance_km",
  FlightsClimbed: "flights",
};

interface Summary {
  move: number;
  moveGoal: number;
  exercise: number;
  exerciseGoal: number;
  stand: number;
  standGoal: number;
}

function number(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? "0");
  return Number.isFinite(parsed) ? parsed : 0;
}

// Attribute dates look like "2024-01-15 07:30:00 +0900"; the prefix is the
// local calendar date, which is the attribution we want.
function localDate(value: string | undefined): string {
  return (value ?? "").slice(0, 10);
}

// metric -> date -> source -> summed value (to expose cross-source overlap).
type Daily = Map<string, Map<string, Map<string, number>>>;

function bump(store: Map<string, number>, key: string, value: number): void {
  store.set(key, (store.get(key) ?? 0) + value);
}

/** Keep the longest prefix so the padded table lines up. */
function pad(value: string, width: number, right = false): string {
  return right ? value.padStart(width) : value.padEnd(width);
}

export async function explore(zipPath: string, recent: number): Promise<void> {
  const summaries = new Map<string, Summary>();
  const daily: Daily = new Map(Object.values(DAILY).map((slug) => [slug, new Map()]));

  for await (const line of exportLines(zipPath)) {
    if (SUMMARY_RE.test(line)) {
      const a = attrs(line);
      const day = a.get("dateComponents") ?? "";
      if (!day) {
        continue;
      }
      summaries.set(day, {
        move: number(a.get("activeEnergyBurned")),
        moveGoal: number(a.get("activeEnergyBurnedGoal")),
        exercise: number(a.get("appleExerciseTime")),
        exerciseGoal: number(a.get("appleExerciseTimeGoal")),
        stand: number(a.get("appleStandHours")),
        standGoal: number(a.get("appleStandHoursGoal")),
      });
      continue;
    }
    const match = RECORD_RE.exec(line);
    if (!match) {
      continue;
    }
    const a = attrs(line);
    const slug = DAILY[match[1]];
    let value = number(a.get("value"));
    // DistanceWalkingRunning can be recorded in miles.
    if (slug === "distance_km" && a.get("unit") === "mi") {
      value *= 1.609344;
    }
    const day = localDate(a.get("startDate"));
    if (!day) {
      continue;
    }
    const byDate = daily.get(slug) as Map<string, Map<string, number>>;
    const sources = byDate.get(day) ?? new Map<string, number>();
    bump(sources, a.get("sourceName") ?? "?", value);
    byDate.set(day, sources);
  }

  console.log("=== ActivitySummary (rings) ===");
  if (summaries.size > 0) {
    const dates = [...summaries.keys()].sort();
    const n = dates.length;
    const total = (pick: (s: Summary) => number): number =>
      [...summaries.values()].reduce((sum, s) => sum + pick(s), 0);
    const closed = (value: (s: Summary) => number, goal: (s: Summary) => number): number =>
      [...summaries.values()].filter((s) => goal(s) && value(s) >= goal(s)).length;
    const moveClosed = closed((s) => s.move, (s) => s.moveGoal);
    const exerciseClosed = closed((s) => s.exercise, (s) => s.exerciseGoal);
    console.log(`days: ${n}  range: ${dates[0]} .. ${dates.at(-1)}`);
    console.log(
      `avg move: ${(total((s) => s.move) / n).toFixed(0)} kcal   ` +
        `avg exercise: ${(total((s) => s.exercise) / n).toFixed(1)} min   ` +
        `avg stand: ${(total((s) => s.stand) / n).toFixed(1)} h`,
    );
    console.log(
      `move ring closed: ${moveClosed}/${n} (${((100 * moveClosed) / n).toFixed(0)}%)   ` +
        `exercise ring closed: ${exerciseClosed}/${n} (${((100 * exerciseClosed) / n).toFixed(0)}%)`,
    );
  } else {
    console.log("NO ActivitySummary elements found -- rings not in this export.");
  }

  for (const slug of Object.values(DAILY)) {
    const byDate = daily.get(slug) as Map<string, Map<string, number>>;
    if (byDate.size === 0) {
      console.log(`\n=== ${slug} ===  (none found)`);
      continue;
    }
    const dates = [...byDate.keys()].sort();
    let naiveTotal = 0;
    let maxTotal = 0;
    let multiSourceDays = 0;
    const sourceDays = new Map<string, number>();
    for (const sources of byDate.values()) {
      let dayTotal = 0;
      for (const [source, value] of sources) {
        dayTotal += value;
        bump(sourceDays, source, 1);
      }
      naiveTotal += dayTotal;
      maxTotal += Math.max(...sources.values());
      if (sources.size > 1) {
        multiSourceDays += 1;
      }
    }
    const unit = slug === "distance_km" ? "km" : "";
    console.log(`\n=== ${slug} ===`);
    console.log(
      `days: ${dates.length}  range: ${dates[0]} .. ${dates.at(-1)}  ` +
        `multi-source days: ${multiSourceDays}`,
    );
    console.log(
      `naive sum-all-sources total: ${naiveTotal.toFixed(0)}${unit}   ` +
        `per-day max-source total: ${maxTotal.toFixed(0)}${unit}`,
    );
    if (naiveTotal) {
      console.log(
        `  => naive overcounts by ${((100 * (naiveTotal - maxTotal)) / naiveTotal).toFixed(1)}% ` +
          "(the double-count gotcha)",
      );
    }
    const sources = [...sourceDays]
      .sort((left, right) => right[1] - left[1])
      .map(([source, count]) => `${source}(${count}d)`);
    console.log(`  sources: ${sources.join(", ")}`);
  }

  console.log(`\n=== recent ${recent} days ===`);
  const steps = daily.get("steps") as Map<string, Map<string, number>>;
  const stepsByDate = new Map<string, number>();
  for (const [day, sources] of steps) {
    stepsByDate.set(day, Math.max(...sources.values()));
  }
  const allDates = [...new Set([...summaries.keys(), ...stepsByDate.keys()])]
    .sort()
    .reverse()
    .slice(0, recent);
  console.log(
    pad("date", 12) + pad("move", 7, true) + pad("exer", 6, true) +
      pad("stand", 7, true) + pad("steps", 9, true),
  );
  for (const day of allDates) {
    const summary = summaries.get(day);
    const show = (value: number | undefined): string =>
      value === undefined ? "-" : value.toFixed(0);
    console.log(
      pad(day, 12) +
        pad(show(summary?.move), 7, true) +
        pad(show(summary?.exercise), 6, true) +
        pad(show(summary?.stand), 7, true) +
        pad(show(stepsByDate.get(day)), 9, true),
    );
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const positional: string[] = [];
  let recent = 14;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--recent") {
      recent = Number.parseInt(argv[index + 1] ?? "", 10);
      index += 1;
    } else {
      positional.push(argv[index]);
    }
  }
  const [zipPath] = positional;
  if (!zipPath || !Number.isInteger(recent)) {
    console.error("usage: bun scripts/activity_explore.ts <export.zip> [--recent 14]");
    return 2;
  }
  await explore(zipPath, recent);
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
