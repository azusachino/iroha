import type { Activity, Lap, RoutePoint, SamplingPoint } from "$lib/api";
import {
  deriveRouteDistanceM,
  populateRouteDistances,
} from "$lib/activity-metrics";
import { isSwimming } from "$lib/sport";

// The motion detail's readings: everything the charts and the laps table show
// is derived from the route, the samplings and the activity record. Keeping
// the derivations here means the route file is template plus wiring.
export interface XAxis {
  values: number[];
  label: string;
}

export interface SamplingChart {
  x: number[];
  values: (number | null)[];
}

export interface DetailChart {
  xValues: number[];
  xLabel: string;
  pace: (number | null)[];
  heartRate: (number | null)[];
  elevation: (number | null)[];
}

export interface CalculatedLap {
  id: string;
  lap_no: number;
  distance_m: number;
  duration_s: number;
  avg_hr?: number;
  avg_pace_s_per_km?: number;
}

// A routeless (indoor) record still carries the run's own samples: the watch
// logs distance and heart-rate <Record> samples inside the workout window, so
// pace, heart rate and lap splits can be derived from them without a GPS fix.
// Mirrors the importer's distanceToMeters (apps/iroha-providers/parsers).
export function distanceToMeters(value: number, unit: string): number {
  switch (unit) {
    case "km":
      return value * 1000;
    case "mi":
      return value * 1609.344;
    default:
      return value;
  }
}

function samplePoints(samplings: SamplingPoint[], type: string) {
  return samplings
    .filter(
      (sampling) =>
        sampling.sampling_type === type &&
        sampling.ts != null &&
        Number.isFinite(sampling.value) &&
        sampling.value > 0,
    )
    .toSorted((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
}

// Distance samples win when present: they both carry the pace timeline (via
// speed populated from consecutive deltas) and ground the lap splits. Speed
// samples are the fallback timeline; they pace the charts but cannot derive
// lap distances. Sample-derived points carry NaN coordinates on purpose: they
// have no geography, so hasRouteLineFor keeps the map panel unrendered.
// The series opens with an origin point (distance 0 at the run's start, the
// activity's started_at when known, else the first sample's ts): the first
// distance sample already sits one logging interval into the run, so without
// the origin the lap splits would begin there and lose that first stretch.
export function sampleRouteFromSamplings(
  samplings: SamplingPoint[],
  startedAt?: string,
): RoutePoint[] {
  const distances = samplePoints(samplings, "distance");
  const speeds = distances.length
    ? []
    : samplePoints(samplings, "running_speed");
  const source = distances.length ? distances : speeds;
  if (source.length === 0) return [];

  let cumulativeM = 0;
  const points: RoutePoint[] = source.map((sampling, index) => {
    if (distances.length)
      cumulativeM += distanceToMeters(sampling.value, sampling.unit);
    return {
      seq: index,
      ts: sampling.ts,
      lat: NaN,
      lon: NaN,
      distance_m: distances.length ? cumulativeM : undefined,
      speed_mps: speeds.length ? sampling.value : undefined,
    };
  });
  if (distances.length) {
    points.unshift({
      seq: 0,
      ts: startedAt ?? distances[0].ts,
      lat: NaN,
      lon: NaN,
      distance_m: 0,
      speed_mps: undefined,
    });
    points.forEach((point, index) => {
      point.seq = index;
    });
  }
  return associateHeartRates(populateSpeed(points), samplings);
}

function populateSpeed(points: RoutePoint[]): RoutePoint[] {
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1];
    const p2 = points[i];
    if (
      p2.speed_mps == null &&
      p1.ts &&
      p2.ts &&
      p1.distance_m != null &&
      p2.distance_m != null
    ) {
      const timeDiff =
        (new Date(p2.ts).getTime() - new Date(p1.ts).getTime()) / 1000;
      if (timeDiff > 0) {
        const distDiff = p2.distance_m - p1.distance_m;
        p2.speed_mps = distDiff / timeDiff;
      }
    }
  }
  return points;
}

export function associateHeartRates(
  points: RoutePoint[],
  samplings: SamplingPoint[],
): RoutePoint[] {
  const hrs = samplings.filter((s) =>
    /heart|(^|_)hr($|_)/i.test(s.sampling_type),
  );
  if (hrs.length === 0) return points;

  const sortedHrs = hrs.toSorted(
    (a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime(),
  );

  return points.map((p) => {
    if (p.heart_rate != null || !p.ts) return p;
    const pTime = new Date(p.ts).getTime();

    let closestHr = sortedHrs[0];
    let minDist = Math.abs(new Date(closestHr.ts).getTime() - pTime);

    for (const hr of sortedHrs) {
      const dist = Math.abs(new Date(hr.ts).getTime() - pTime);
      if (dist < minDist) {
        minDist = dist;
        closestHr = hr;
      } else if (dist > minDist) {
        break;
      }
    }

    if (minDist <= 15000) {
      return { ...p, heart_rate: closestHr.value };
    }
    return p;
  });
}

export function processRoute(
  route: RoutePoint[] | null | undefined,
  samplings: SamplingPoint[],
): RoutePoint[] {
  if (!route || route.length === 0) return [];
  let pts = populateRouteDistances(route);
  pts = populateSpeed(pts);
  pts = associateHeartRates(pts, samplings);
  return pts;
}

export function derivedDistanceM(
  activity: Activity | null,
  route: RoutePoint[] | null | undefined,
): number | undefined {
  return activity?.distance_m == null
    ? deriveRouteDistanceM(route ?? [])
    : undefined;
}

// Choose an x-axis shared by all route-derived charts: distance if every
// point has it, else elapsed time, else the raw sequence number.
export function xAxisFor(processedRoute: RoutePoint[]): XAxis {
  if (processedRoute.length === 0) return { values: [], label: "Point" };
  if (processedRoute.every((p) => p.distance_m != null)) {
    return {
      values: processedRoute.map((p) => (p.distance_m as number) / 1000),
      label: "Distance (km)",
    };
  }
  if (processedRoute.every((p) => p.ts != null)) {
    const t0 = new Date(processedRoute[0].ts as string).getTime();
    return {
      values: processedRoute.map(
        (p) => (new Date(p.ts as string).getTime() - t0) / 60000,
      ),
      label: "Time (min)",
    };
  }
  return { values: processedRoute.map((p) => p.seq), label: "Point" };
}

export function columnFor(
  processedRoute: RoutePoint[],
  get: (p: RoutePoint) => number | null | undefined,
): (number | null)[] {
  return processedRoute.map((p) => {
    const v = get(p);
    return v == null || !Number.isFinite(v) ? null : v;
  });
}

export function hasData(values: (number | null)[]): boolean {
  return values.some((v) => v != null);
}

// Pace derived from speed (s/km = 1000 / m/s); guard against zero/idle speed.
export function paceSeriesFor(
  processedRoute: RoutePoint[],
  sportType: string | undefined,
): (number | null)[] {
  return processedRoute.map((p) => {
    if (
      p.speed_mps == null ||
      !Number.isFinite(p.speed_mps) ||
      p.speed_mps <= 0
    )
      return null;
    return (isSwimming(sportType) ? 100 : 1000) / p.speed_mps;
  });
}

// Fallback heart-rate series from samplings when route points carry no HR.
export function hrSamplingChartFor(
  samplings: SamplingPoint[],
  hasRouteHeartRate: boolean,
): SamplingChart | null {
  if (hasRouteHeartRate) return null;
  const hr = samplings.filter((s) =>
    /heart|(^|_)hr($|_)/i.test(s.sampling_type),
  );
  if (hr.length === 0) return null;
  const t0 = new Date(hr[0].ts).getTime();
  return {
    x: hr.map((s) => (new Date(s.ts).getTime() - t0) / 60000),
    values: hr.map((s) => (Number.isFinite(s.value) ? s.value : null)),
  };
}

// Theme detail pages receive the same canonical series as the fallback
// page. Prefer route-enriched measurements so pace, elevation, and heart
// rate share one axis; fall back to the sampled heart-rate stream when a
// source has no route geometry.
export function detailChartFor(input: {
  xAxis: XAxis;
  pace: (number | null)[];
  heartRate: (number | null)[];
  elevation: (number | null)[];
  hrSamplingChart: SamplingChart | null;
}): DetailChart | null {
  if (
    hasData(input.pace) ||
    hasData(input.heartRate) ||
    hasData(input.elevation)
  ) {
    return {
      xValues: input.xAxis.values,
      xLabel: input.xAxis.label,
      pace: input.pace,
      heartRate: input.heartRate,
      elevation: input.elevation,
    };
  }
  if (input.hrSamplingChart) {
    return {
      xValues: input.hrSamplingChart.x,
      xLabel: "Time (min)",
      pace: Array.from(
        { length: input.hrSamplingChart.values.length },
        () => null,
      ),
      heartRate: input.hrSamplingChart.values,
      elevation: Array.from(
        { length: input.hrSamplingChart.values.length },
        () => null,
      ),
    };
  }
  return null;
}

export function hasRouteLineFor(processedRoute: RoutePoint[]): boolean {
  return (
    processedRoute.filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon),
    ).length >= 2
  );
}

export function calculateLapsFromRoute(
  routePoints: RoutePoint[],
  sportType: string,
): CalculatedLap[] {
  if (!/run|walk|hike|ride|cycl|swim/.test(sportType.toLowerCase())) return [];
  if (routePoints.length < 2) return [];

  // Filter and sort points that have distance and timestamp
  const points = routePoints
    .filter((p) => p.distance_m != null && p.ts != null)
    .sort((a, b) => (a.distance_m as number) - (b.distance_m as number));

  if (points.length < 2) return [];

  const calculatedLaps: CalculatedLap[] = [];
  let startIdx = 0;
  let lapNo = 1;

  for (let i = 1; i < points.length; i++) {
    const startPoint = points[startIdx];
    const currentPoint = points[i];
    const segmentDist =
      (currentPoint.distance_m as number) - (startPoint.distance_m as number);

    const splitMeters = /swim/.test(sportType.toLowerCase()) ? 100 : 1000;
    // When we cross a split boundary, or if it's the very last point
    const isLastPoint = i === points.length - 1;
    if (
      segmentDist >= splitMeters ||
      (isLastPoint && segmentDist > splitMeters * 0.1)
    ) {
      const startTs = new Date(startPoint.ts as string).getTime();
      const endTs = new Date(currentPoint.ts as string).getTime();
      const durationS = (endTs - startTs) / 1000;

      // Average HR in this segment
      const hrs = points
        .slice(startIdx, i + 1)
        .map((p) => p.heart_rate)
        .filter((hr): hr is number => hr != null && hr > 0);
      const avgHr =
        hrs.length > 0
          ? hrs.reduce((sum, h) => sum + h, 0) / hrs.length
          : undefined;

      const avgPace =
        segmentDist > 0 ? durationS / (segmentDist / splitMeters) : undefined;

      calculatedLaps.push({
        id: `derived-lap-${lapNo}`,
        lap_no: lapNo,
        distance_m: segmentDist,
        duration_s: durationS,
        avg_hr: avgHr,
        avg_pace_s_per_km: avgPace,
      });

      lapNo++;
      startIdx = i;
    }
  }

  return calculatedLaps;
}

// Measured laps win; a route-derived split table fills in when the source has
// none, and nothing shows when neither exists.
export function displayLapsFor(
  laps: Lap[],
  activity: Activity | null,
  processedRoute: RoutePoint[],
): Lap[] {
  const hasMeasuredLap = laps.some(
    (lap) =>
      (lap.distance_m ?? 0) > 0 ||
      (lap.duration_s ?? 0) > 0 ||
      lap.avg_hr != null ||
      lap.avg_pace_s_per_km != null,
  );
  if (!activity) return [];
  if (processedRoute && processedRoute.length >= 2) {
    const calculated = calculateLapsFromRoute(
      processedRoute,
      activity.sport_type,
    );
    if (calculated.length > 0) return calculated;
  }
  return hasMeasuredLap ? laps : [];
}
