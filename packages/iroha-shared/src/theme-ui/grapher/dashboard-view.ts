import type { DashboardThemeProps } from "../../view-contracts/dashboard-view";
import {
  formatDistance,
  formatHumanDuration,
  formatMetricValue,
} from "../../format/format";
import { shiftMonth } from "../../format/month";
import { buildActivityHeatmap } from "../components/activity-heatmap";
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
  calendarActiveDayCount: number;
  comparison: { difference: number; previous: { key: string } } | null;
  secondaryItems: DashboardSecondaryItem[];
  emptyNotes: string[];
  sports: { key: string; activity_count: number }[];
}

type ViewInput = Pick<
  DashboardThemeProps,
  | "summary"
  | "activeDays"
  | "heatmapEndDay"
  | "streak"
  | "sleepMonths"
  | "sportsByMonth"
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
  sleepMonths,
  sportsByMonth,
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

  // Every figure beside the period distance reads the same months it does.
  const windowStart = shiftMonth(heatmapEndDay.slice(0, 7), -(period - 1));
  const windowEnd = heatmapEndDay.slice(0, 7);
  const inWindow = (month: string) =>
    month >= windowStart && month <= windowEnd;
  const activeDayCount = activeDays.filter(
    (day) => day.activity_count > 0 && inWindow(day.day.slice(0, 7)),
  ).length;
  const nights = sleepMonths.filter((entry) => inWindow(entry.month));
  const nightCount = nights.reduce((sum, entry) => sum + entry.night_count, 0);
  const asleepS = nights.reduce((sum, entry) => sum + entry.asleep_s, 0);
  const finishedCount = (mediaAggregates?.completions_by_month ?? [])
    .filter((entry) => inWindow(entry.month))
    .reduce((sum, entry) => sum + entry.count, 0);

  const secondaryItems: DashboardSecondaryItem[] = [];
  if (summary) {
    if (summary.totals.activity_count > 0) {
      secondaryItems.push({
        label: "Movement",
        value:
          activeDayCount === 1
            ? "1 day"
            : `${formatMetricValue(activeDayCount, "count")} days`,
        // The streak is a fact about today, so it stays a note beside the
        // period's own count.
        detail: /^0\b/.test(streak.trim())
          ? "Active days"
          : `Active days · current streak ${streak}`,
        href: "/motion",
        linkLabel: "Explore movement →",
      });
    }

    if (!sleepLoading && !sleepError && sleepMonths.length > 0) {
      secondaryItems.push({
        label: "Main sleep",
        value: nightCount > 0 ? formatHumanDuration(asleepS / nightCount) : "—",
        detail:
          nightCount > 0 ? "Average per night" : "No nights in this window",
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
        value: formatMetricValue(finishedCount, "count"),
        detail: `Finished · ${formatMetricValue(mediaAggregates?.totals.item_count ?? 0, "count")} items in total`,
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
      } else if (sleepMonths.length === 0) {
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

  const sportCounts = new Map<string, number>();
  for (const entry of sportsByMonth) {
    if (!inWindow(entry.month)) continue;
    sportCounts.set(
      entry.sport,
      (sportCounts.get(entry.sport) ?? 0) + entry.activity_count,
    );
  }
  const sports = Array.from(sportCounts, ([key, activity_count]) => ({
    key,
    activity_count,
  }))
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
    // The calendar always draws its own 365 days, whatever the period.
    calendarActiveDayCount: buildActivityHeatmap(activeDays, heatmapEndDay)
      .activeDayCount,
    comparison,
    secondaryItems,
    emptyNotes,
    sports,
  };
}
