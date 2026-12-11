import type { ActivitySummaryBucket } from "../domain/activity";

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface YearSeries {
  year: string;
  cumulative: (number | null)[];
  lastIdx: number;
  unknownFrom?: number;
}

export interface YearDelta {
  diff: number;
  ahead: boolean;
  month: string;
}

/** Cumulative month-by-month distance for one year, null after the last observation. */
export function yearSeries(
  byMonth: ActivitySummaryBucket[],
  year: string,
): YearSeries | null {
  const monthly = new Array(12).fill(0);
  let seen = false;
  let lastIdx = -1;
  let unknownFrom: number | undefined;
  for (const bucket of byMonth) {
    if (!bucket.key.startsWith(`${year}-`)) continue;
    const idx = Number(bucket.key.slice(5, 7)) - 1;
    if (idx < 0 || idx > 11) continue;
    monthly[idx] = bucket.distance_m;
    if (bucket.distance_unknown_count > 0)
      unknownFrom = Math.min(unknownFrom ?? idx, idx);
    seen = true;
    if (idx > lastIdx) lastIdx = idx;
  }
  if (!seen) return null;
  let running = 0;
  return {
    year,
    cumulative: monthly.map((value, index) => {
      if (index > lastIdx || (unknownFrom !== undefined && index >= unknownFrom))
        return null;
      running += value;
      return running;
    }),
    lastIdx,
    unknownFrom,
  };
}

/** Distance ahead of or behind the prior year at the same month, if both have one. */
export function yearDelta(
  current: YearSeries | null,
  prior: YearSeries | null,
): YearDelta | null {
  if (!current || !prior) return null;
  const idx = current.lastIdx;
  const cur = current.cumulative[idx];
  const previous = prior.cumulative[Math.min(idx, prior.lastIdx)];
  if (cur == null || previous == null) return null;
  const diff = cur - previous;
  return { diff, ahead: diff >= 0, month: MONTHS[idx] };
}
