import type { ActivityThemeProps } from "../../view-contracts/activity-view";
import type { MetricSeriesResponse } from "../../components/metric-series";
import {
  formatCanonicalMonth,
  formatDistance,
  formatDuration,
} from "../../format/format";
import { DISPLAY_LOCALE } from "../../format/locale";
import { sportLabel } from "../../domain/sport";

const MOVEMENT_CHART_MIN_POINTS = 3;

export interface MovementRow {
  period: string;
  distance_m: number | null;
  duration_s: number | null;
  observedDays: number;
}

/** The focal band's primary metric, structurally FocalBand's FocalPrimaryMetric. */
export interface ActivitiesPrimaryMetric {
  label: string;
  value: string;
  detail?: string;
}

/** The focal band's secondary item, structurally FocalBand's FocalSecondaryItem. */
export interface ActivitiesSecondaryItem {
  label: string;
  value: string;
  detail?: string;
}

export interface ActivitiesView {
  movementRows: MovementRow[];
  observedMovementRows: MovementRow[];
  expectedMovementPeriods: number;
  /** True when the series has too few observed periods to draw a chart. */
  useShortMovementSummary: boolean;
  shortMovementSummary: string;
  primaryMetric: ActivitiesPrimaryMetric;
  secondaryItems: ActivitiesSecondaryItem[];
  emptyNote: string | undefined;
}

type MovementInput = Pick<
  ActivityThemeProps,
  "activitySeries" | "activityDurationSeries" | "activitySeriesError"
>;

type SummaryInput = Pick<
  ActivityThemeProps,
  | "displaySummary"
  | "summaryScope"
  | "summaryDistanceUnknownCount"
  | "sportOptions"
  | "sportType"
>;

function aggregatePeriodValue(
  response: MetricSeriesResponse | null | undefined,
  period: string,
): number | null {
  let total = 0;
  let observed = false;
  for (const item of response?.series ?? []) {
    const point = item.points.find((candidate) => candidate.period === period);
    if (point && "value" in point && point.value != null) {
      total += point.value;
      observed = true;
    }
  }
  return observed ? total : null;
}

function periodObservedDays(
  response: MetricSeriesResponse | null | undefined,
  period: string,
): number {
  return (response?.series ?? []).reduce(
    (max, item) =>
      Math.max(
        max,
        item.points.find((point) => point.period === period)?.observed_days ?? 0,
      ),
    0,
  );
}

export function formatSeriesPeriod(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) return formatCanonicalMonth(period);
  return period;
}

function movementView({
  activitySeries,
  activityDurationSeries,
  activitySeriesError,
}: MovementInput) {
  const movementPeriods =
    activitySeries?.series[0]?.points.map((point) => point.period) ?? [];
  const expectedMovementPeriods = Math.max(
    0,
    ...(activitySeries?.series ?? []).map(
      (item) => item.coverage.expected_periods,
    ),
  );
  const movementRows = movementPeriods
    .map((period) => ({
      period,
      distance_m: aggregatePeriodValue(activitySeries, period),
      duration_s: aggregatePeriodValue(activityDurationSeries, period),
      observedDays: periodObservedDays(activitySeries, period),
    }))
    .toReversed();
  const observedMovementRows = movementRows.filter(
    (row) => row.distance_m != null || row.duration_s != null,
  );
  const useShortMovementSummary =
    !!activitySeries &&
    !activitySeriesError &&
    movementPeriods.length > 0 &&
    observedMovementRows.length < MOVEMENT_CHART_MIN_POINTS;

  const grain = activitySeries?.period.grain ?? "period";
  const chronological = observedMovementRows.toReversed();
  const shortMovementSummary = !useShortMovementSummary
    ? ""
    : chronological.length === 0
      ? `No ${grain}s observed in this scope.`
      : chronological.length === 1
        ? `Single ${grain} observed: ${formatSeriesPeriod(chronological[0].period)} · ${formatDistance(chronological[0].distance_m)} · ${formatDuration(chronological[0].duration_s)}.`
        : chronological.length === 2
          ? `Two ${grain}s observed: ${formatSeriesPeriod(chronological[0].period)} (${formatDistance(chronological[0].distance_m)}, ${formatDuration(chronological[0].duration_s)}) and ${formatSeriesPeriod(chronological[1].period)} (${formatDistance(chronological[1].distance_m)}, ${formatDuration(chronological[1].duration_s)}).`
          : "";

  return {
    movementRows,
    observedMovementRows,
    expectedMovementPeriods,
    useShortMovementSummary,
    shortMovementSummary,
  };
}

function summaryView({
  displaySummary,
  summaryScope,
  summaryDistanceUnknownCount,
  sportOptions,
  sportType,
}: SummaryInput) {
  const primaryMetric: ActivitiesPrimaryMetric = !displaySummary
    ? { label: "Distance", value: "—", detail: summaryScope || undefined }
    : displaySummary.distance_m != null
      ? {
          label: "Distance",
          value: formatDistance(displaySummary.distance_m),
          detail: summaryScope || undefined,
        }
      : {
          label: "Moving time",
          value: formatDuration(displaySummary.duration_s),
          detail: summaryScope || undefined,
        };

  const items: ActivitiesSecondaryItem[] = [];
  if (displaySummary) {
    items.push({
      label: "Sessions",
      value: displaySummary.activity_count.toLocaleString(DISPLAY_LOCALE),
    });
    if (displaySummary.distance_m != null && displaySummary.duration_s > 0) {
      items.push({
        label: "Moving time",
        value: formatDuration(displaySummary.duration_s),
      });
    }
  }
  if (sportOptions.length > 0) {
    items.push({
      label: "Sports",
      value: sportOptions.length.toLocaleString(DISPLAY_LOCALE),
      detail: sportType ? `Filtered: ${sportLabel(sportType)}` : undefined,
    });
  }

  const notes: string[] = [];
  if (summaryDistanceUnknownCount > 0) {
    notes.push(
      `${summaryDistanceUnknownCount.toLocaleString(DISPLAY_LOCALE)} ${summaryDistanceUnknownCount === 1 ? "session has" : "sessions have"} no observed distance.`,
    );
  }
  if (displaySummary && displaySummary.activity_count === 0) {
    notes.push("No activity sessions in this observed scope.");
  }

  return {
    primaryMetric,
    secondaryItems: items,
    emptyNote: notes.length ? notes.join(" · ") : undefined,
  };
}

/** The movement series, the focal band and the empty note for one observed scope. */
export function activitiesView(
  input: MovementInput & SummaryInput,
): ActivitiesView {
  return { ...movementView(input), ...summaryView(input) };
}
