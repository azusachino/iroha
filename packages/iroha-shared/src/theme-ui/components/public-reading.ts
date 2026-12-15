import type { PublicBook } from "../../domain/public-book";
import { parseCalendarDate } from "../../format/date";
import { MONTH_NUMBER_LABELS, MONTH_OPTIONS } from "../../format/month";

// The reading panel's prop contracts, shared by every look that renders the
// public reading composition: the archive owns the calendar scope, so the
// panel renders the year it was given and asks for another one instead of
// filtering a multi-year list. Undated books are not a year either, so they
// arrive as their own group: the archive counts them from the index and
// fetches them when the group opens.
export interface PublicReadingPanelProps {
  books: PublicBook[];
  years?: { year: number; books: number }[];
  selected?: string;
  onSelect?: (scope: string) => void;
  undatedCount?: number;
  undatedStartsOpen?: boolean;
  undatedBooks?: PublicBook[];
  undatedLoading?: boolean;
  undatedFailed?: boolean;
  onRequestUndated?: () => void;
}

/** The books-finished-by-year trend chart's contract, shared by both looks. */
export interface PublicReadingTrendProps {
  yearly: [string, number][];
  trend: { year: string; count: number }[];
  trendRange: string;
  selectedYear: string;
  decades: number[];
  onChooseYear: (year: string) => void;
  onChooseTrendRange: (range: string) => void;
}

/** The selected year's list contract, shared by both looks. */
export interface PublicReadingYearProps {
  selectedYear: string;
  visible: PublicBook[];
  monthly: MonthCompletion[];
  maxMonth: number;
  undatedCount?: number;
  undatedStartsOpen?: boolean;
  undatedBooks?: PublicBook[];
  undatedLoading?: boolean;
  undatedFailed?: boolean;
  onRequestUndated?: () => void;
}

/**
 * The work's own title when the source recorded one; the resolved title is
 * shown beneath it instead of being thrown away.
 */
export function originalTitleOf(book: PublicBook): string | null {
  const value = book.original_title?.trim();
  return value && value !== book.title.trim() ? value : null;
}

/**
 * The undated group's toggle wiring: opening the group fetches its books.
 * The looks keep their own `<details>` markup; both hand this handler to it.
 */
export function undatedOpenHandler(onRequestUndated?: () => void) {
  return (event: Event) => {
    const details = event.currentTarget as HTMLDetailsElement | null;
    if (details?.open) onRequestUndated?.();
  };
}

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
