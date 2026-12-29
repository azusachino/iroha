// The activity detail's shared display derivations: the session summary's
// items, the exact record's evidence items, the missing-measurement note
// and the laps panel's provenance wording. One definition, consumed by
// Grapher's composition (FocalBand primary + stats grid + evidence dl) and
// Almanac's composition (ruled figure rows) so the two languages cannot
// disagree about what a record says. DB-free and unit-testable; every value
// is the shared formatters' output for the record's own fields.
import type { Activity } from "../../domain/activity";
import {
  formatDistance,
  formatDuration,
  formatHr,
  formatPace,
  formatSwimmingPace,
} from "../../format/format";

const DASH = "—";

/** One display item: a label and the formatter's value for it, with the
 * optional detail line only the primary summary item carries. */
export interface ActivityDetailItem {
  label: string;
  value: string;
  detail?: string;
}

export type ActivitySummaryInput = {
  activity: Activity;
  /** The page's distance fallback (route/samples derived), when the record
   * itself carries no distance. */
  derivedDistanceM?: number;
  swimming: boolean;
  /** The source's brand label, from the shared `sourceBrand`. */
  sourceLabel: string;
};

// Sources round their times, so a smaller gap is not a pause.
const PAUSE_FLOOR_S = 5;

/** Start to finish, when that is longer than the recorded duration. Apple's
 * duration leaves pauses out, so the two differ only for a paused session. */
function pausedElapsedSeconds(activity: Activity): number | undefined {
  if (activity.duration_s == null || !activity.ended_at) return undefined;
  const elapsedS =
    (Date.parse(activity.ended_at) - Date.parse(activity.started_at)) / 1000;
  return elapsedS - activity.duration_s > PAUSE_FLOOR_S ? elapsedS : undefined;
}

/** The session summary's items, in reading order: the primary distance
 * (or duration when the record carries no distance) first, then the
 * secondary stats, then the source. A field the record does not carry drops
 * its secondary item instead of printing a dash the summary would have to
 * explain; the primary falls back through distance → duration so the focal
 * figure always has a label. Elevation joins only a thin summary — fewer
 * than three secondary items — the same fill-in rule both compositions
 * render. */
export function activitySummaryItems(
  input: ActivitySummaryInput,
): ActivityDetailItem[] {
  const { activity, swimming, sourceLabel } = input;
  const distance = activity.distance_m ?? input.derivedDistanceM;
  const paceValue = swimming
    ? formatSwimmingPace(distance, activity.duration_s)
    : formatPace(activity.avg_pace_s_per_km);

  const primary: ActivityDetailItem =
    distance != null
      ? {
          label: "Distance",
          value: formatDistance(distance),
          detail:
            activity.duration_s != null
              ? `${formatDuration(activity.duration_s)} active`
              : undefined,
        }
      : { label: "Duration", value: formatDuration(activity.duration_s) };

  const secondary: ActivityDetailItem[] = [];
  if (activity.duration_s != null) {
    secondary.push({
      label: "Active time",
      value: formatDuration(activity.duration_s),
    });
  }
  const elapsedS = pausedElapsedSeconds(activity);
  if (elapsedS != null) {
    secondary.push({
      label: "Elapsed time",
      value: formatDuration(elapsedS),
    });
  }
  if (activity.moving_time_s != null) {
    secondary.push({
      label: "Moving time",
      value: formatDuration(activity.moving_time_s),
    });
  }
  if (paceValue !== DASH) {
    secondary.push({
      label: swimming ? "Pace / 100m" : "Average pace",
      value: paceValue,
    });
  }
  if (activity.avg_hr != null) {
    secondary.push({
      label: "Average HR",
      value: formatHr(activity.avg_hr),
    });
  }
  if (activity.max_hr != null) {
    secondary.push({
      label: "Max HR",
      value: formatHr(activity.max_hr),
    });
  }
  if (secondary.length < 3 && (activity.elevation_gain_m ?? 0) > 0) {
    secondary.push({
      label: "Elevation",
      value: formatDistance(activity.elevation_gain_m),
    });
  }
  secondary.push({ label: "Source", value: sourceLabel });
  return [primary, ...secondary];
}

export type ActivityEvidenceInput = {
  activity: Activity;
  /** Whether the page's samples stream has arrived; before it has, the
   * count reads as a dash rather than a premature zero. */
  samplesReady: boolean;
  sampleCount: number;
  routeReady: boolean;
  routeCount: number;
};

/** The exact record's evidence items: the source measurement counts the
 * page loaded, with the record's own moving time and maximum heart rate.
 * Moving time comes from GPS, so a record without a route has no such item. */
export function activityEvidenceItems(
  input: ActivityEvidenceInput,
): ActivityDetailItem[] {
  return [
    {
      label: "Samples",
      value: input.samplesReady ? String(input.sampleCount) : DASH,
    },
    ...(input.activity.moving_time_s == null
      ? []
      : [
          {
            label: "Moving time",
            value: formatDuration(input.activity.moving_time_s),
          },
        ]),
    { label: "Maximum HR", value: formatHr(input.activity.max_hr) },
    {
      label: "Route points",
      value: input.routeReady ? String(input.routeCount) : DASH,
    },
  ];
}

/** The muted note under the summary: which measurements the record itself
 * does not carry. Undefined when the record is missing neither. */
export function activityMissingNote(activity: Activity): string | undefined {
  const missing: string[] = [];
  if (activity.avg_hr == null) missing.push("Average HR unavailable");
  if (activity.elevation_gain_m == null)
    missing.push("Elevation unavailable");
  return missing.length ? missing.join(" · ") : undefined;
}

/** The laps panel's provenance line: where the splits came from. */
export function lapsPanelMeta(
  lapsDerived: boolean,
  indoor: boolean,
): string {
  if (!lapsDerived) return "Measured intervals";
  return indoor ? "Sample-derived intervals" : "Route-derived intervals";
}
