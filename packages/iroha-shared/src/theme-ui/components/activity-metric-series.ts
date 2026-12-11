import type { MetricSeriesResponse } from "../../components/metric-series";
import { formatCanonicalMonth, formatDistance } from "../../format/format";

type Point = { period: string; value: number | null; observed_days: number };

export interface ActivityMetricTableRow {
  period: string;
  value: number | null;
  duration: number | null;
  observedDays: number;
}

export interface ActivityMetricSeries {
  periods: string[];
  observedPeriodCount: number;
  expectedPeriodCount: number;
  totalDistance: (number | null)[];
  totalDuration: (number | null)[];
  sportBreakdown: { sport: string; total: number }[];
  tableRows: ActivityMetricTableRow[];
}

function pointsFor(item: MetricSeriesResponse["series"][number]): Point[] {
  return item.points.map((point) => ({
    period: point.period,
    value: "value" in point ? (point.value ?? null) : null,
    observed_days: point.observed_days,
  }));
}

function aggregateValues(
  response: MetricSeriesResponse | null | undefined,
  periodsToRead: string[],
  divisor = 1,
): (number | null)[] {
  return periodsToRead.map((period) => {
    let total = 0;
    let observed = false;
    for (const item of response?.series ?? []) {
      const point = pointsFor(item).find(
        (candidate) => candidate.period === period,
      );
      if (point?.value != null) {
        total += point.value;
        observed = true;
      }
    }
    return observed ? total / divisor : null;
  });
}

function observedDaysFor(
  response: MetricSeriesResponse | null | undefined,
  period: string,
): number {
  return (response?.series ?? []).reduce(
    (max, item) =>
      Math.max(
        max,
        pointsFor(item).find((point) => point.period === period)
          ?.observed_days ?? 0,
      ),
    0,
  );
}

export function labelForPeriod(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) return formatCanonicalMonth(period);
  return period;
}

export function formatKm(value: number): string {
  return formatDistance(value * 1000);
}

export function formatTime(value: number): string {
  const seconds = Math.round(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Distance, duration, sport composition and the exact table for one scope. */
export function activityMetricSeries(
  series: MetricSeriesResponse | null | undefined,
  durationSeries: MetricSeriesResponse | null | undefined,
): ActivityMetricSeries {
  const periods = series?.series[0]?.points.map((point) => point.period) ?? [];
  const totalDistance = aggregateValues(series, periods, 1000);
  const totalDuration = aggregateValues(durationSeries, periods);

  return {
    periods,
    observedPeriodCount: new Set(
      (series?.series ?? []).flatMap((item) =>
        pointsFor(item)
          .filter((point) => point.value != null)
          .map((point) => point.period),
      ),
    ).size,
    expectedPeriodCount: Math.max(
      0,
      ...(series?.series ?? []).map((item) => item.coverage.expected_periods),
    ),
    totalDistance,
    totalDuration,
    sportBreakdown: (series?.series ?? [])
      .map((item) => {
        const sport = item.dimensions.sport ?? "all";
        const total = pointsFor(item).reduce(
          (sum, point) => sum + (point.value ?? 0),
          0,
        );
        return { sport, total: total / 1000 };
      })
      .filter((item) => item.total > 0)
      .sort((left, right) => right.total - left.total),
    tableRows: periods
      .map((period, index) => ({
        period,
        value: totalDistance[index],
        duration: totalDuration[index],
        observedDays: observedDaysFor(series, period),
      }))
      .toReversed(),
  };
}
