import { formatSport } from "$lib/format";
import {
  canonicalSport,
  isDistanceSport,
  sportLabel,
} from "@iroha/shared/domain/sport";
import type { Activity, Meta } from "./types";

export type PublicSortKey =
  "started_at" | "sport_type" | "distance_m" | "avg_pace_s_per_km";

export type PublicSortEntry = { id: PublicSortKey; desc: boolean };

export type PublicActivityTotals = {
  activity_count: number;
  distance_m: number;
  distance_known_count: number;
  distance_unknown_count: number;
  duration_s: number;
  duration_known_count: number;
  moving_time_s: number;
  moving_time_known_count: number;
};

export type PublicSportBucket = {
  key: string;
  activity_count: number;
  distance_m: number;
  duration_s: number;
  moving_time_s: number;
};

export const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function isNonDistanceSport(
  sport?: string,
  distanceM?: number,
): boolean {
  if (distanceM == null || distanceM <= 0) return true;
  // One distance-sport list, the shared taxonomy's, so a second guess here
  // cannot disagree with the pill, the badge or the table columns.
  return !isDistanceSport(sport);
}

// The words a provider stores when its workout title only names the sport
// Apple Health calls it ("Running" for run, "CardioDance" for cardio_dance).
const SYSTEM_SPORT_TITLES: Record<string, readonly string[]> = {
  run: ["run", "running"],
  walk: ["walk", "walking"],
  hike: ["hike", "hiking"],
  ride: ["ride", "riding", "cycle", "cycling", "bike", "biking"],
  swim: ["swim", "swimming"],
};

/** True when a stored title is only the provider's own name for the sport. */
export function isSystemSportTitle(title: string, sport?: string): boolean {
  const normalized = formatSport(title).toLowerCase();
  if (!normalized || normalized === "—") return true;
  if (normalized === formatSport(sport).toLowerCase()) return true;
  const words = SYSTEM_SPORT_TITLES[canonicalSport(sport)] ?? [];
  return words.includes(normalized);
}

/**
 * The name a public surface shows for an activity: the shared taxonomy's human
 * label when the stored title is only the provider's name for the sport, and
 * the custom title verbatim ("Sunday loop") when it says something else.
 */
export function displayActivityTitle(activity: Activity): string {
  const title = activity.title?.trim() ?? "";
  return isSystemSportTitle(title, activity.sport_type)
    ? sportLabel(activity.sport_type)
    : title;
}

/**
 * Every family the index reports a public record for, in at least one year or
 * with no usable date. An empty index reports none. A family missing here has
 * no tab: its panel could only ever be empty, and its part would be a request
 * for nothing. An undated record counts as a record here, or an archive whose
 * whole family is undated (every game, on the live site) would lose its tab.
 */
export function familiesWithRecords(
  meta?: Pick<Meta, "years" | "undated">,
): Set<string> {
  const families = new Set<string>();
  for (const year of meta?.years ?? []) {
    for (const [family, count] of Object.entries(year)) {
      if (family !== "year" && typeof count === "number" && count > 0)
        families.add(family);
    }
  }
  for (const [family, count] of Object.entries(meta?.undated ?? {})) {
    if (typeof count === "number" && count > 0) families.add(family);
  }
  return families;
}

/**
 * Names which records a total covers, when it is not every record: a moving
 * time that only some activities recorded must not read as the year's total.
 */
export function populationCaption(
  known: number,
  total: number,
  noun: string,
): string | undefined {
  if (total === 0 || known >= total) return undefined;
  return `${noun} for ${known} of ${total} activities`;
}

export function isCycling(sport?: string): boolean {
  const s = sport?.toLowerCase() ?? "";
  return s.includes("ride") || s.includes("cycl") || s.includes("bik");
}

export function isSwimming(sport?: string): boolean {
  return (sport?.toLowerCase() ?? "").includes("swim");
}

export function formatCyclingSpeed(
  distanceM?: number,
  durationS?: number,
): string {
  if (distanceM == null || durationS == null || durationS <= 0) return "—";
  return `${(distanceM / 1000 / (durationS / 3600)).toFixed(1)} km/h`;
}

export function formatSwimmingPace(
  distanceM?: number,
  durationS?: number,
): string {
  if (distanceM == null || durationS == null || durationS <= 0) return "—";
  const pace100m = durationS / (distanceM / 100);
  const m = Math.floor(pace100m / 60);
  const s = Math.round(pace100m % 60);
  return `${m}:${String(s).padStart(2, "0")} /100m`;
}

export function cityLabel(city: string, status?: string): string {
  if (status === "pending") return "Location pending";
  if (status === "unknown" || city === "Unknown") return "Location unavailable";
  return city;
}

export function summarizePublicActivities(
  scoped: Activity[],
): PublicActivityTotals {
  return scoped.reduce(
    (acc, activity) => {
      const hasDistance = activity.distance_m != null;
      const hasDuration = activity.duration_s != null;
      const hasMovingTime = activity.moving_time_s != null;
      const isUnknownDistance =
        !hasDistance && isDistanceSport(activity.sport_type);
      // One field per total: moving time never falls back to full duration, or
      // one tile would quietly mean two different quantities.
      return {
        activity_count: acc.activity_count + 1,
        distance_m: acc.distance_m + (activity.distance_m ?? 0),
        distance_known_count: acc.distance_known_count + (hasDistance ? 1 : 0),
        distance_unknown_count:
          acc.distance_unknown_count + (isUnknownDistance ? 1 : 0),
        duration_s: acc.duration_s + (activity.duration_s ?? 0),
        duration_known_count: acc.duration_known_count + (hasDuration ? 1 : 0),
        moving_time_s: acc.moving_time_s + (activity.moving_time_s ?? 0),
        moving_time_known_count:
          acc.moving_time_known_count + (hasMovingTime ? 1 : 0),
      };
    },
    {
      activity_count: 0,
      distance_m: 0,
      distance_known_count: 0,
      distance_unknown_count: 0,
      duration_s: 0,
      duration_known_count: 0,
      moving_time_s: 0,
      moving_time_known_count: 0,
    },
  );
}

export function buildPublicSportBuckets(
  scoped: Activity[],
): PublicSportBucket[] {
  const buckets = new Map<string, PublicSportBucket>();
  for (const activity of scoped) {
    const bucket = buckets.get(activity.sport_type) ?? {
      key: activity.sport_type,
      activity_count: 0,
      distance_m: 0,
      duration_s: 0,
      moving_time_s: 0,
    };
    bucket.activity_count += 1;
    bucket.distance_m += activity.distance_m ?? 0;
    bucket.duration_s += activity.duration_s ?? 0;
    bucket.moving_time_s += activity.moving_time_s ?? 0;
    buckets.set(activity.sport_type, bucket);
  }
  return Array.from(buckets.values()).toSorted(
    (a, b) => b.activity_count - a.activity_count,
  );
}

export function sortPublicActivities(
  activities: Activity[],
  sorting: PublicSortEntry[],
): Activity[] {
  const sort = sorting[0];
  if (!sort) return [...activities];
  const numeric = ["distance_m", "avg_pace_s_per_km"].includes(sort.id);
  const key = sort.id as keyof Activity;
  return activities.toSorted((a, b) => {
    const left = numeric ? Number(a[key] ?? -Infinity) : String(a[key] ?? "");
    const right = numeric ? Number(b[key] ?? -Infinity) : String(b[key] ?? "");
    const result = left < right ? -1 : left > right ? 1 : 0;
    return sort.desc ? -result : result;
  });
}
