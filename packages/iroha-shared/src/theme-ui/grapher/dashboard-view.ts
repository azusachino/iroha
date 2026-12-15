import type { DashboardThemeProps } from "../../view-contracts/dashboard-view";
import {
  formatDistance,
  formatElevation,
  formatHumanDuration,
  formatMetricValue,
} from "../../format/format";
import { buildMonthlyDistanceSeries } from "../components/monthly-distance";

export type DashboardPeriod = 6 | 12 | 24;

export const DASHBOARD_PERIODS: DashboardPeriod[] = [6, 12, 24];

/** The focal band's secondary item, structurally FocalBand's FocalSecondaryItem. */
export interface DashboardSecondaryItem {
  label: string;
  value: string;
  detail?: string;
  href?: string;
  linkLabel?: string;
}

export interface DashboardView {
  periodLabel: string;
  monthly: ReturnType<typeof buildMonthlyDistanceSeries>;
  activeMonths: ReturnType<typeof buildMonthlyDistanceSeries>;
  primaryDistanceValue: string;
  periodActivityCount: number;
  periodDurationS: number;
  activeDayCount: number;
  comparison: { difference: number; previous: { key: string } } | null;
  secondaryItems: DashboardSecondaryItem[];
  emptyNotes: string[];
  sports: NonNullable<DashboardThemeProps["summary"]>["by_sport"];
}

type ViewInput = Pick<
  DashboardThemeProps,
  | "summary"
  | "activeDays"
  | "heatmapEndDay"
  | "streak"
  | "sleepSummary"
  | "sleepLoading"
  | "sleepError"
  | "mediaAggregates"
  | "mediaLoading"
  | "mediaError"
  | "routes"
> & { period: DashboardPeriod };

/**
 * Everything the overview reads for the selected chart range: the monthly
 * series, its totals, the focal band's secondary items and the empty notes.
 */
export function dashboardView({
  period,
  summary,
  activeDays,
  heatmapEndDay,
  streak,
  sleepSummary,
  sleepLoading,
  sleepError,
  mediaAggregates,
  mediaLoading,
  mediaError,
  routes,
}: ViewInput): DashboardView {
  const monthly = buildMonthlyDistanceSeries(
    summary?.by_month ?? [],
    heatmapEndDay.slice(0, 7),
    period,
  );
  const activeMonths = monthly.filter((bucket) => bucket.distance_m > 0);
  const periodBucketKeys = new Set(monthly.map((bucket) => bucket.key));
  const periodBuckets = (summary?.by_month ?? []).filter((bucket) =>
    periodBucketKeys.has(bucket.key),
  );
  const periodDistanceM = periodBuckets.reduce(
    (sum, bucket) => sum + bucket.distance_m,
    0,
  );
  const periodActivityCount = periodBuckets.reduce(
    (sum, bucket) => sum + bucket.activity_count,
    0,
  );
  const periodDurationS = periodBuckets.reduce(
    (sum, bucket) => sum + (bucket.moving_time_s || bucket.duration_s),
    0,
  );
  const primaryDistanceValue = (() => {
    if (!summary) return "—";
    if (
      summary.totals.distance_unknown_count > 0 &&
      summary.totals.distance_known_count === 0
    ) {
      return "—";
    }
    return formatDistance(periodDistanceM);
  })();

  const activeDayCount = activeDays.filter(
    (day) => day.activity_count > 0,
  ).length;

  const movementSecondary = (() => {
    if (!summary || summary.totals.activity_count <= 0) return null;
    if (!/^0\b/.test(streak.trim())) {
      return { value: streak, detail: "Active streak" };
    }
    if (activeDayCount > 0) {
      return {
        value:
          activeDayCount === 1
            ? "1 day"
            : `${formatMetricValue(activeDayCount, "count")} days`,
        detail: "Active days",
      };
    }
    if (summary.totals.elevation_gain_m > 0) {
      return {
        value: formatElevation(summary.totals.elevation_gain_m),
        detail: "Total elevation gain",
      };
    }
    if (summary.by_sport.length > 0) {
      return {
        value: formatMetricValue(summary.by_sport.length, "count"),
        detail:
          summary.by_sport.length === 1 ? "Activity type" : "Activity types",
      };
    }
    return {
      value: formatMetricValue(summary.totals.activity_count, "count"),
      detail: "All-time records",
    };
  })();

  const secondaryItems: DashboardSecondaryItem[] = [];
  if (summary) {
    if (movementSecondary) {
      secondaryItems.push({
        label: "Movement",
        value: movementSecondary.value,
        detail: movementSecondary.detail,
        href: "/motion",
        linkLabel: "Explore movement →",
      });
    }

    if (!sleepLoading && !sleepError && sleepSummary.nightCount > 0) {
      secondaryItems.push({
        label: "Main sleep",
        value: formatHumanDuration(sleepSummary.averageAsleepS),
        detail: "Average per night",
        href: "/night",
        linkLabel: "Explore sleep →",
      });
    }

    if (
      !mediaLoading &&
      !mediaError &&
      (mediaAggregates?.totals.item_count ?? 0) > 0
    ) {
      secondaryItems.push({
        label: "Library",
        value: formatMetricValue(
          mediaAggregates?.totals.item_count ?? 0,
          "count",
        ),
        detail: "Total items",
        href: "/library",
        linkLabel: "Explore library →",
      });
    }
  }

  const emptyNotes: string[] = [];
  if (summary) {
    if (summary.totals.activity_count === 0) {
      emptyNotes.push("Movement has no records");
    }
    if (!sleepLoading) {
      if (sleepError) {
        emptyNotes.push("Sleep unavailable");
      } else if (sleepSummary.nightCount === 0) {
        emptyNotes.push("Sleep has no records");
      }
    }
    if (!mediaLoading) {
      if (mediaError) {
        emptyNotes.push("Library unavailable");
      } else if ((mediaAggregates?.totals.item_count ?? 0) === 0) {
        emptyNotes.push("Library has no records");
      }
    }
    if (!routes || routes.features.length === 0) {
      emptyNotes.push("No routes recorded yet");
    }
  }

  const sports = (summary?.by_sport ?? [])
    .toSorted((left, right) => right.activity_count - left.activity_count)
    .slice(0, 5);

  const comparison =
    monthly.length < 2
      ? null
      : {
          difference:
            monthly[monthly.length - 1].distance_m -
            monthly[monthly.length - 2].distance_m,
          previous: monthly[monthly.length - 2],
        };

  return {
    periodLabel: `Last ${period} months`,
    monthly,
    activeMonths,
    primaryDistanceValue,
    periodActivityCount,
    periodDurationS,
    activeDayCount,
    comparison,
    secondaryItems,
    emptyNotes,
    sports,
  };
}
