import type { MonthlyReportSeries } from "../../domain/report";
import { formatCanonicalMonth } from "../../format/format";
import { DISPLAY_LOCALE } from "../../format/locale";
import { healthMetricLabel } from "../../domain/health-metric-labels";

export type MonthlyReportPoint = MonthlyReportSeries["reports"][number];

// One hue per trend chart, drawn from tokens that do not follow a theme's
// accent, so twelve stacked charts are told apart at a glance instead of
// all wearing the accent color. Slots go to charts in display order.
const TREND_COLOR_VARS = [
  "--sport-run",
  "--sport-other",
  "--sport-walk",
  "--mark-violet",
  "--mark-magenta",
  "--mark-amber",
  "--mark-teal",
  "--sport-swim",
  "--accent-2",
  "--sport-hike",
  "--ring-exercise",
  "--accent",
];

export function trendColor(slot: number): string {
  return `var(${TREND_COLOR_VARS[slot % TREND_COLOR_VARS.length]})`;
}

export function trendNumber(value: number): string {
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    maximumFractionDigits: 1,
  }).format(value);
}

export function trendDelta(
  values: (number | null)[],
  formatter: (value: number) => string,
): string {
  const observed = values.filter(
    (value): value is number => value != null && Number.isFinite(value),
  );
  if (observed.length < 2) return "Need two observed months";
  const change = observed.at(-1)! - observed.at(-2)!;
  if (change === 0) return "Stable vs prior observed month";
  return (
    (change > 0 ? "+" : "−") +
    formatter(Math.abs(change)) +
    " vs prior observed month"
  );
}

export interface TrendHealthMetric {
  metric: string;
  label: string;
  unit: string;
  values: (number | null)[];
}

export interface TrendExpenseCurrency {
  currency: string;
  exponent: number;
  values: (number | null)[];
}

export interface TrendSeries {
  categories: string[];
  calendarOpenMonths: string[];
  collectionUnknownMonths: string[];
  movementValues: (number | null)[];
  sleepValues: (number | null)[];
  health: TrendHealthMetric[];
  mediaValues: (number | null)[];
  mediaCompletedValues: (number | null)[];
  expenses: TrendExpenseCurrency[];
}

function healthAverages(point: MonthlyReportPoint, metric: string) {
  return point.daily_health?.metric_averages.find(
    (item) => item.metric === metric,
  );
}

/** Every plotted series for the twelve-month window, in display order. */
export function trendSeries(points: MonthlyReportPoint[]): TrendSeries {
  const categories = points.map((point) => formatCanonicalMonth(point.month));
  const monthsWhere = (test: (point: MonthlyReportPoint) => boolean) =>
    points.filter(test).map((point) => formatCanonicalMonth(point.month));

  const metricNames = new Set<string>();
  const currencies = new Set<string>();
  for (const point of points) {
    for (const item of point.daily_health?.metric_averages ?? []) {
      metricNames.add(item.metric);
    }
    for (const item of point.expenses?.totals_by_currency ?? []) {
      currencies.add(item.currency);
    }
  }

  return {
    categories,
    calendarOpenMonths: monthsWhere(
      (point) => point.completeness === "partial",
    ),
    collectionUnknownMonths: monthsWhere(
      (point) => point.collection_completeness === "unknown",
    ),
    movementValues: points.map((point) =>
      point.movement == null ? null : point.movement.distance_m / 1000,
    ),
    sleepValues: points.map((point) =>
      point.sleep == null ? null : point.sleep.average_asleep_s / 3600,
    ),
    health: [...metricNames].sort().map((metric) => ({
      metric,
      label: healthMetricLabel(metric),
      unit:
        points
          .map((point) => healthAverages(point, metric)?.unit)
          .find((unit) => unit != null) ?? "",
      values: points.map(
        (point) => healthAverages(point, metric)?.value ?? null,
      ),
    })),
    mediaValues: points.map((point) => point.media?.event_count ?? null),
    mediaCompletedValues: points.map(
      (point) => point.media?.completed_count ?? null,
    ),
    expenses: [...currencies].sort().map((currency) => {
      const totals = points.map((point) =>
        point.expenses?.totals_by_currency.find(
          (item) => item.currency === currency,
        ),
      );
      return {
        currency,
        exponent:
          totals.find((total) => total?.currency_exponent != null)
            ?.currency_exponent ?? (currency === "JPY" ? 0 : 2),
        values: totals.map((total) => total?.amount_minor ?? null),
      };
    }),
  };
}
