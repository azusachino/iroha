import type {
  ActivityDetail,
  ActivityDetailLap,
  ActivityDetailRoutePoint,
  ActivityDetailSampling,
  RouteFeatureCollection,
} from "$lib/public/types";
import { MAX_PACE_S } from "$lib/activity-metrics";
import {
  formatDistance,
  formatDuration,
  formatHr,
  formatPace,
} from "$lib/format";

// The archive activity detail's readings: route processing, chart columns,
// heart-rate zones and distance splits, all derived from one canonical
// activity record. Pure, so the component is template plus chart wiring.
export type ProcessedPoint = ActivityDetailRoutePoint & {
  distance_m: number;
  speed_mps?: number;
  heart_rate?: number;
};

export type DisplayLap = ActivityDetailLap & {
  distance_m: number;
  duration_s: number;
  avg_pace_s_per_km: number;
};

export interface HeartRateZone {
  label: string;
  min: number;
  max: number;
  color: string;
  count: number;
}

export function haversineMeters(
  a: ActivityDetailRoutePoint,
  b: ActivityDetailRoutePoint,
): number {
  const earthRadius = 6_371_000;
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const lat1 = a.lat * radians;
  const lat2 = b.lat * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export function processRoute(
  route: ActivityDetailRoutePoint[],
  heartRateSamples: ActivityDetailSampling[],
): ProcessedPoint[] {
  let distance = 0;
  const points = route.map((point, index) => {
    if (point.distance_m != null) {
      distance = point.distance_m;
    } else if (index > 0) {
      distance += haversineMeters(route[index - 1], point);
    }
    return { ...point, distance_m: point.distance_m ?? distance };
  });
  const samples = heartRateSamples.toSorted(
    (a, b) => Date.parse(a.ts) - Date.parse(b.ts),
  );
  return points.map((point, index) => {
    let speed = point.speed_mps;
    if (speed == null && index > 0 && point.ts && points[index - 1].ts) {
      const seconds =
        (Date.parse(point.ts) - Date.parse(points[index - 1].ts!)) / 1000;
      const meters = point.distance_m - points[index - 1].distance_m;
      if (seconds > 0 && meters >= 0) speed = meters / seconds;
    }
    let heartRate = point.heart_rate;
    if (heartRate == null && point.ts && samples.length > 0) {
      const timestamp = Date.parse(point.ts);
      let closest = samples[0];
      let closestDistance = Math.abs(Date.parse(closest.ts) - timestamp);
      for (const sample of samples) {
        const sampleDistance = Math.abs(Date.parse(sample.ts) - timestamp);
        if (sampleDistance < closestDistance) {
          closest = sample;
          closestDistance = sampleDistance;
        }
      }
      if (closestDistance <= 15_000) heartRate = closest.value;
    }
    return { ...point, speed_mps: speed, heart_rate: heartRate };
  });
}

export function paceSeries(
  processedRoute: ProcessedPoint[],
  paceUnitMeters: number,
): (number | null)[] {
  return processedRoute.map((point) => {
    if (point.speed_mps == null || point.speed_mps <= 0) return null;
    const pace = paceUnitMeters / point.speed_mps;
    return pace <= MAX_PACE_S ? pace : null;
  });
}

// Route heart rate when there is one; otherwise the sampled stream, so a
// source without geometry still shows intensity.
export function heartRateSeries(
  processedRoute: ProcessedPoint[],
  heartRateSamples: ActivityDetailSampling[],
): (number | null)[] {
  return processedRoute.length > 0
    ? processedRoute.map((point) => point.heart_rate ?? null)
    : heartRateSamples.map((sample) => sample.value);
}

export function measuredHeartRate(
  heartRateValues: (number | null)[],
): number[] {
  return heartRateValues.filter(
    (value): value is number => value != null && value > 0,
  );
}

export function heartRateZones(measured: number[]): HeartRateZone[] {
  if (measured.length === 0) return [];
  const maxHr = Math.max(...measured);
  return [
    { label: "Easy", min: 0, max: 0.7, color: "#10b981" },
    { label: "Steady", min: 0.7, max: 0.8, color: "#f59e0b" },
    { label: "Tempo", min: 0.8, max: 0.9, color: "#fb923c" },
    { label: "Hard", min: 0.9, max: 2, color: "#f43f5e" },
  ]
    .map((zone) => ({
      ...zone,
      count: measured.filter(
        (value) => value <= maxHr * zone.max && value > maxHr * zone.min,
      ).length,
    }))
    .filter((zone) => zone.count > 0);
}

export function displayLaps(input: {
  sourceLaps: ActivityDetailLap[];
  supportsDistanceSplits: boolean;
  processedRoute: ProcessedPoint[];
  paceUnitMeters: number;
}): DisplayLap[] {
  const { sourceLaps, supportsDistanceSplits, processedRoute, paceUnitMeters } =
    input;
  if (sourceLaps.length > 0) return sourceLaps as DisplayLap[];
  if (!supportsDistanceSplits) return [];
  if (processedRoute.length < 2) return [];
  const laps: DisplayLap[] = [];
  let startIndex = 0;
  let lapNo = 1;
  for (let index = 1; index < processedRoute.length; index++) {
    const distance =
      processedRoute[index].distance_m - processedRoute[startIndex].distance_m;
    const isLast = index === processedRoute.length - 1;
    if (
      distance < paceUnitMeters &&
      !(isLast && distance > paceUnitMeters * 0.1)
    )
      continue;
    const start = processedRoute[startIndex];
    const end = processedRoute[index];
    const duration =
      start.ts && end.ts
        ? (Date.parse(end.ts) - Date.parse(start.ts)) / 1000
        : 0;
    if (distance > 0 && duration > 0) {
      const hrValues = processedRoute
        .slice(startIndex, index + 1)
        .map((point) => point.heart_rate)
        .filter((value): value is number => value != null);
      laps.push({
        id: `derived-lap-${lapNo}`,
        lap_no: lapNo,
        distance_m: distance,
        duration_s: duration,
        avg_pace_s_per_km: duration / (distance / paceUnitMeters),
        avg_hr:
          hrValues.length > 0
            ? hrValues.reduce((sum, value) => sum + value, 0) / hrValues.length
            : undefined,
      });
      lapNo += 1;
      startIndex = index;
    }
  }
  return laps;
}

// Swim pace reads per 100 m; everything else per kilometre.
export function formatActivityPace(
  value: number | undefined,
  isSwimming: boolean,
): string {
  const formatted = formatPace(value);
  return isSwimming ? formatted.replace("/km", "/100m") : formatted;
}

export function formatSummaryPace(
  activity: ActivityDetail["activity"],
  isSwimming: boolean,
): string {
  if (isSwimming && activity.distance_m && activity.duration_s) {
    return formatPace(
      activity.duration_s / (activity.distance_m / 100),
    ).replace("/km", "/100m");
  }
  return formatActivityPace(activity.avg_pace_s_per_km, isSwimming);
}

export function routeFeaturesFor(
  activity: ActivityDetail["activity"],
  route: ActivityDetailRoutePoint[],
): RouteFeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: route.map((point) => [point.lon, point.lat]),
        },
        properties: {
          activity_id: activity.id,
          sport_type: activity.sport_type,
          year: activity.started_at.slice(0, 4),
        },
      },
    ],
  };
}

// The laps tooltip names the split's distance and duration next to its pace.
export function lapsTooltip(lap: DisplayLap, pace: string): string {
  return `Split ${lap.lap_no}<br/>${pace}<br/>${formatDistance(lap.distance_m)} · ${formatDuration(lap.duration_s)}${lap.avg_hr != null ? `<br/>${formatHr(lap.avg_hr)}` : ""}`;
}
