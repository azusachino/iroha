// Pure, DB-free shaping for the Night page's summaries — one definition
// consumed by every language's composition: Grapher's focal band and
// Almanac's ruled figures render the same labels and values from these
// helpers, each in its own visual language. Extracted from the derivations
// that lived locally inside grapher/Sleep.svelte so the compositions
// cannot drift; a wording change lands once and both pages move together.
import type {
  FocalPrimaryMetric,
  FocalSecondaryItem,
} from "../../components/FocalBand.svelte";
import type { SleepAggregateBucket, SleepSession } from "../../domain/sleep";
import { formatDateOnly, formatDuration } from "../../format/format";
import { DISPLAY_LOCALE } from "../../format/locale";

/** The per-night bar chart needs at least this many nights to be worth
 * drawing; fewer nights read as a sentence instead. */
export const NIGHT_CHART_MIN_POINTS = 3;

/** The page reads newest-first, while the wire returns oldest-first. */
export function reversedSessions(sessions: SleepSession[]): SleepSession[] {
  return sessions.toReversed();
}

export function hasRecordedNights(
  sessions: SleepSession[],
  averageAsleep: number | null,
  sleepSummary: SleepAggregateBucket | null | undefined,
): boolean {
  return (
    (sleepSummary?.session_count ?? 0) > 0 ||
    averageAsleep != null ||
    sessions.length > 0
  );
}

/** Each stage's share of the scope's staged sleep, as the short "Deep 14%"
 * strings the summaries show. The bucket carries sums over every main sleep,
 * and a sum only says how long the scope is; a share reads the same for a
 * month, a year or a lifetime. */
export function sleepStageSplits(
  sleepSummary: SleepAggregateBucket | null | undefined,
): string[] {
  if (!sleepSummary) return [];
  const stages = [
    { label: "Deep", seconds: sleepSummary.deep_s },
    { label: "REM", seconds: sleepSummary.rem_s },
    { label: "Core", seconds: sleepSummary.core_s },
  ].filter((stage) => stage.seconds > 0);
  const total = stages.reduce((sum, stage) => sum + stage.seconds, 0);
  return stages.map(
    (stage) => `${stage.label} ${Math.round((stage.seconds / total) * 100)}%`,
  );
}

/** The focal figure: the average main sleep, or the dash when nothing was
 * recorded, with the recorded main-sleep count as its provenance. */
export function sleepPrimaryMetric(
  averageAsleep: number | null,
  sleepSummary: SleepAggregateBucket | null | undefined,
): FocalPrimaryMetric {
  return {
    label: "Average main sleep",
    value: averageAsleep == null ? "—" : formatDuration(averageAsleep),
    detail:
      sleepSummary && sleepSummary.main_sleep_count > 0
        ? `${sleepSummary.main_sleep_count.toLocaleString(DISPLAY_LOCALE)} main ${sleepSummary.main_sleep_count === 1 ? "sleep" : "sleeps"}`
        : undefined,
  };
}

/** The band's secondary figures: average efficiency, the recorded session
 * count with its main/nap split, and the stage splits. Absent facts are
 * omitted, never guessed. */
export function sleepSecondaryItems(
  averageEfficiency: number | null,
  sleepSummary: SleepAggregateBucket | null | undefined,
  stageSplits: string[],
): FocalSecondaryItem[] {
  const items: FocalSecondaryItem[] = [];

  if (averageEfficiency != null) {
    items.push({
      label: "Average efficiency",
      value: `${Math.round(averageEfficiency * 100)}%`,
    });
  }

  if (sleepSummary && sleepSummary.session_count > 0) {
    items.push({
      label: "Recorded sessions",
      value: sleepSummary.session_count.toLocaleString(DISPLAY_LOCALE),
      detail:
        sleepSummary.nap_count > 0
          ? `${sleepSummary.main_sleep_count.toLocaleString(DISPLAY_LOCALE)} main · ${sleepSummary.nap_count.toLocaleString(DISPLAY_LOCALE)} ${sleepSummary.nap_count === 1 ? "nap" : "naps"}`
          : undefined,
    });
  }

  if (stageSplits.length > 0) {
    items.push({
      label: "Stage splits",
      value: stageSplits[0],
      detail: stageSplits.slice(1).join(" · ") || undefined,
    });
  }

  return items;
}

/** What the observed scope is missing, in the shared wording both
 * compositions show when a figure has nothing to stand on. */
export function sleepEmptyNotes(
  averageAsleep: number | null,
  averageEfficiency: number | null,
  sleepSummary: SleepAggregateBucket | null | undefined,
): string[] {
  const notes: string[] = [];
  const stageSplits = sleepStageSplits(sleepSummary);

  if (averageAsleep == null) {
    notes.push("Main sleep duration unavailable");
  }
  if (averageEfficiency == null) {
    notes.push("Efficiency unavailable");
  }
  if (sleepSummary && sleepSummary.session_count === 0) {
    notes.push("No sleep sessions recorded");
  } else if (sleepSummary && stageSplits.length === 0) {
    notes.push("No sleep stage splits recorded");
  }

  return notes;
}

/** A one- or two-night series is too short for the bar chart, so the page
 * says what the nights recorded instead. Longer series draw the chart. */
export function sleepShortSeriesSummary(chartSessions: SleepSession[]): string {
  if (chartSessions.length === 1) {
    const only = chartSessions[0];
    return `Single night recorded: ${formatDateOnly(only.wake_date)} · ${formatDuration(only.asleep_s)} asleep (${Math.round(only.efficiency * 100)}% efficiency).`;
  }
  if (chartSessions.length === 2) {
    const [first, second] = chartSessions;
    return `Two nights recorded: ${formatDateOnly(first.wake_date)} (${formatDuration(first.asleep_s)}) and ${formatDateOnly(second.wake_date)} (${formatDuration(second.asleep_s)}).`;
  }
  return "";
}
