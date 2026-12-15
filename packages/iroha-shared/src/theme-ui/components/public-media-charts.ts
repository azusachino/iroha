import type { PublicMediaEntry } from "../../domain/public-media";
import { mediaTypeLabel } from "../../domain/media";
import { MONTH_NUMBER_LABELS } from "../../format/month";

// Derivations for the public showcase's media charts. The wire entries are the
// evidence: a completion is placed in a month only where the source's own date
// and precision allow it, never inferred from a progress or update field.

/**
 * Where a completion is filed under for the given year: the month (1–12) the
 * bars place it in, "yearOnly" when it is real but has no month, or null when
 * it is not a completion the source dated itself. Counts only a completion
 * date the source stated: `date_basis` of "completed" at day or month
 * precision, or a day-precision `finished_at` from a payload that predates
 * the basis field. This is the one copy of that selection rule.
 */
function completionMonthInYear(
  entry: PublicMediaEntry,
  year: string,
): number | "yearOnly" | null {
  if (entry.status !== "completed") return null;
  const basis = entry.date_basis ?? (entry.finished_at ? "completed" : null);
  if (basis !== "completed") return null;
  const date = entry.date ?? entry.finished_at ?? null;
  if (!date?.startsWith(`${year}-`)) return null;
  const precision = entry.date_precision ?? "day";
  if (precision === "year") return "yearOnly";
  const month = Number(date.slice(5, 7));
  return month >= 1 && month <= 12 ? month : null;
}

export interface MediaMonthPoint {
  label: string;
  count: number;
}

/**
 * Completions per calendar month for the given year, twelve points always, so
 * the bars line up month for month. `yearOnly` counts that year's completions
 * the bars cannot place (year-precision dates); it is the chart's note.
 */
export function monthlyMediaCompletions(
  entries: PublicMediaEntry[],
  year: string,
): { points: MediaMonthPoint[]; yearOnly: number } {
  const points = MONTH_NUMBER_LABELS.map((label) => ({ label, count: 0 }));
  let yearOnly = 0;
  for (const entry of entries) {
    const placed = completionMonthInYear(entry, year);
    if (placed === "yearOnly") yearOnly += 1;
    else if (placed !== null) points[placed - 1].count += 1;
  }
  return { points, yearOnly };
}

export interface MediaFormatPoint {
  label: string;
  count: number;
}

/**
 * The share of entries by format for the given entries, most common first and
 * ties broken by label, so a dominant format never hides a small one by an
 * unstable key order. Labels come from the shared taxonomy helper.
 */
export function mediaFormatSplit(
  entries: PublicMediaEntry[],
): MediaFormatPoint[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const label = mediaTypeLabel(entry.format);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface MediaScorePoint {
  label: string;
  count: number;
}

/**
 * Ten bars from a server score bucket array: index `i` counts scores in
 * `(i, i+1]` on 0–10. Returns null when the field is absent (an older
 * server), which the chart renders as a note rather than an error.
 */
export function mediaScoreBars(
  buckets: number[] | undefined,
): MediaScorePoint[] | null {
  if (!buckets || buckets.length !== 10) return null;
  return buckets.map((count, index) => ({
    label: `${index}–${index + 1}`,
    count,
  }));
}

export interface MediaYearPoint {
  year: string;
  count: number;
}

/** The counts an Almanac stat row shows for one family tab. */
export interface MediaFamilyStats {
  /** The selected year's entries: the row the formats chart sums. */
  titles: number;
  /** Entries the source itself marks completed. */
  completed: number;
  /** Entries the source itself marks in progress. */
  inProgress: number;
  /** The meta index's count for the family across published years: the
   * titles-by-year chart's total, not the selected year's part. */
  filed: number;
}

/**
 * The stat row's four counts, derived from the same wire data the charts read:
 * the selected year's entries and the meta year index. `filed` reuses the
 * yearly chart's own selection (a four-digit year and a numeric family count)
 * so the two surfaces can never disagree about the archive's total.
 */
export function mediaFamilyStats(
  entries: PublicMediaEntry[],
  years: { year: number }[],
  family: string,
): MediaFamilyStats {
  let completed = 0;
  let inProgress = 0;
  for (const entry of entries) {
    if (entry.status === "completed") completed += 1;
    else if (entry.status === "in_progress") inProgress += 1;
  }
  let filed = 0;
  for (const row of years) {
    const count = (row as unknown as Record<string, unknown>)[family];
    if (typeof count === "number" && /^\d{4}$/.test(String(row.year))) {
      filed += count;
    }
  }
  return { titles: entries.length, completed, inProgress, filed };
}

/**
 * Titles filed under each year, oldest first so the bars read left to right.
 * The meta index is the source: a family's list may hold only one year, and
 * the label is what the archive files there, not completions.
 */
export function yearlyMediaTotals(
  years: { year: number }[],
  family: string,
): MediaYearPoint[] {
  return years
    .map((entry) => ({
      year: String(entry.year),
      // The family is one of the index's own count fields (anime, games,
      // manga); the cast only reads it dynamically.
      count: (entry as unknown as Record<string, unknown>)[family],
    }))
    .filter(
      (point): point is MediaYearPoint =>
        typeof point.count === "number" && /^\d{4}$/.test(point.year),
    )
    .toSorted((a, b) => a.year.localeCompare(b.year));
}
