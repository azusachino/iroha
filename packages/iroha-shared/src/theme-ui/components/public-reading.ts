import type { PublicBook } from "../../domain/public-book";
import { parseCalendarDate } from "../../format/date";
import { MONTH_NUMBER_LABELS, MONTH_OPTIONS } from "../../format/month";

// Completion dates are calendar dates supplied by the public projection.
// Never use a start or update time to invent a completion date.
export function completionDate(book: PublicBook): string | null {
  return parseCalendarDate(book.finished_at);
}

/**
 * Completions per year, newest first. The archive's year index is the source
 * when it supplies one; the supplied rows win for the years they cover, since
 * they are what the chart draws and the list itself may hold only one year.
 */
export function yearlyCompletions(
  books: PublicBook[],
  years: { year: number; books: number }[],
): [string, number][] {
  const counts = new Map<string, number>();
  for (const { year, books: count } of years) {
    counts.set(String(year), count);
  }
  const seen = new Map<string, number>();
  for (const book of books) {
    const year = completionDate(book)?.slice(0, 4);
    if (year) seen.set(year, (seen.get(year) ?? 0) + 1);
  }
  for (const [year, count] of seen) counts.set(year, count);
  return [...counts].sort(([a], [b]) => b.localeCompare(a));
}

/** The books finished in the selected year, most recent first. */
export function visibleBooks(
  books: PublicBook[],
  selectedYear: string,
): PublicBook[] {
  return books
    .filter((book) => completionDate(book)?.startsWith(`${selectedYear}-`))
    .toSorted(
      (a, b) =>
        (completionDate(b) ?? "").localeCompare(completionDate(a) ?? "") ||
        a.title.localeCompare(b.title),
    );
}

export interface MonthCompletion {
  month: string;
  label: string;
  count: number;
}

/** Completions per calendar month for the given rows, one entry per month. */
export function monthlyCompletions(visible: PublicBook[]): MonthCompletion[] {
  return MONTH_OPTIONS.map(({ label: month }, index) => ({
    month,
    label: MONTH_NUMBER_LABELS[index],
    count: visible.filter(
      (book) => Number(completionDate(book)?.slice(5, 7)) === index + 1,
    ).length,
  }));
}
