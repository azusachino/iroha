import type { RoutePoint, SamplingPoint } from "$lib/api";
import {
  paceSeriesFor,
  type SamplingChart,
  type XAxis,
} from "./motion-detail-series";

// The routeless (indoor) run's elapsed-time readings. Its own samples, not a
// GPS route, are the evidence: pace derives from consecutive distance deltas
// (or the recorded speed stream), and the run's other per-sample series —
// power, stride, energy, as the Apple Health parser stores them — chart as
// their own panels. Keeping the derivations here keeps the route file
// template plus wiring, like motion-detail-series.ts does for the route.

// The pace series is derived, not measured, so the chart says so: this
// caption states the source and the smoothing actually applied.
export function paceCaptionFor(samplings: SamplingPoint[]): string {
  const fromDistance = samplings.some((s) => s.sampling_type === "distance");
  return fromDistance
    ? "Pace from the run's distance samples: consecutive deltas, 30 s rolling mean"
    : "Pace from the run's speed samples: 30 s rolling mean";
}

// Elapsed time for the sample-derived series. An indoor record's points all
// carry cumulative distance, but the run's effort reads against wall-clock
// time — the same axis the heart-rate chart uses — so the distance branch of
// xAxisFor is deliberately not taken here.
export function elapsedXAxisFor(processedRoute: RoutePoint[]): XAxis {
  if (processedRoute.length === 0 || processedRoute.some((p) => p.ts == null)) {
    return { values: [], label: "Time (min)" };
  }
  const t0 = new Date(processedRoute[0].ts as string).getTime();
  return {
    values: processedRoute.map(
      (p) => (new Date(p.ts as string).getTime() - t0) / 60000,
    ),
    label: "Time (min)",
  };
}

// Centered rolling mean over a time window: each value is averaged with the
// values whose timestamps fall within windowMs/2 of its own. A sample
// sparser than the window keeps its own value; nulls never contribute.
export function rollingMeanByTime(
  timesMs: number[],
  values: (number | null)[],
  windowMs: number,
): (number | null)[] {
  return values.map((value, i) => {
    if (value == null) return null;
    const center = timesMs[i];
    if (!Number.isFinite(center)) return value;
    let sum = 0;
    let count = 0;
    for (let j = 0; j < values.length; j++) {
      const t = timesMs[j];
      if (values[j] == null || !Number.isFinite(t)) continue;
      if (Math.abs(t - center) <= windowMs / 2) {
        sum += values[j] as number;
        count += 1;
      }
    }
    return count > 0 ? sum / count : null;
  });
}

// Pace over elapsed time from the sample route's speeds, smoothed with a
// 30 s centered rolling mean: minute-scale distance deltas are noisy enough
// that a single interval misreads a treadmill surge as the run's pace.
export function smoothedPaceFor(
  processedRoute: RoutePoint[],
  sportType: string | undefined,
  windowS = 30,
): (number | null)[] {
  const pace = paceSeriesFor(processedRoute, sportType);
  const timesMs = processedRoute.map((p) =>
    p.ts ? new Date(p.ts).getTime() : NaN,
  );
  return rollingMeanByTime(timesMs, pace, windowS * 1000);
}

// One stored per-sample series over elapsed time, anchored at the run's
// start when known (else the series' own first sample) so its axis matches
// the pace and heart-rate charts. These are recorded measurements, not
// deltas, so exact values are plotted and zero-valued samples (a pause at
// 0 W) are kept.
export function samplingElapsedChartFor(
  samplings: SamplingPoint[],
  type: string,
  startedAt?: string,
): SamplingChart | null {
  const rows = samplings
    .filter(
      (sampling) =>
        sampling.sampling_type === type &&
        sampling.ts != null &&
        Number.isFinite(sampling.value),
    )
    .toSorted((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
  if (rows.length === 0) return null;
  const t0 = new Date(startedAt ?? rows[0].ts).getTime();
  return {
    x: rows.map((s) => (new Date(s.ts).getTime() - t0) / 60000),
    values: rows.map((s) => (Number.isFinite(s.value) ? s.value : null)),
  };
}

// The per-sample series a run can carry besides pace and heart rate, as the
// Apple Health parser captures them (apps/iroha-providers/parsers/
// apple_health_sampling.go). Health Auto Export workouts carry heart rate
// only, and a series the run's samples do not include renders no panel.
export interface SampleSeriesDef {
  type: string;
  title: string;
  axisLabel: string;
  // Fallback when the stored samples carry no unit of their own.
  unit: string;
}

export const RUN_SAMPLE_SERIES: SampleSeriesDef[] = [
  {
    type: "running_power",
    title: "Running power",
    axisLabel: "Power",
    unit: "W",
  },
  {
    type: "stride_length",
    title: "Stride length",
    axisLabel: "Stride",
    unit: "m",
  },
  {
    type: "active_energy",
    title: "Active energy",
    axisLabel: "Energy",
    unit: "kcal",
  },
];

// The unit the samples themselves carry — the first sample's non-empty unit
// field — falling back to the catalog default. Apple Health writes W, m and
// kcal today, but the sample's own field is the truth, not this catalog.
export function samplingUnitFor(
  samplings: SamplingPoint[],
  type: string,
  fallback = "",
): string {
  const sample = samplings.find(
    (s) => s.sampling_type === type && s.unit != null && s.unit.trim() !== "",
  );
  return sample ? sample.unit.trim() : fallback;
}

export interface SampleSeriesPanel {
  type: string;
  title: string;
  axisLabel: string;
  unit: string;
  caption: string;
  chart: SamplingChart;
}

// The panels the run's own samples support, in catalog order. The unit is
// the samples' own, and the caption carries it so the axis, the table and
// the caption name the same unit.
export function runSampleChartsFor(
  samplings: SamplingPoint[],
  startedAt?: string,
): SampleSeriesPanel[] {
  return RUN_SAMPLE_SERIES.flatMap((def) => {
    const chart = samplingElapsedChartFor(samplings, def.type, startedAt);
    if (!chart) return [];
    const unit = samplingUnitFor(samplings, def.type, def.unit);
    return [
      {
        type: def.type,
        title: def.title,
        axisLabel: def.axisLabel,
        unit,
        caption: `Recorded ${def.title.toLowerCase()} samples${unit ? ` (${unit})` : ""}, exact values`,
        chart,
      },
    ];
  });
}
