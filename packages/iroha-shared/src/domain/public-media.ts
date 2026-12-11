// The public anime and games parts are a privacy-trimmed projection of the
// canonical media records: public identity, format, status, optional unit
// progress and dates. Scores, provider ids, matching metadata and notes never
// ship. Progress is null when the title has no counted unit (most games).
// original_title is the work's own title in its own language; it is absent
// when the source recorded none, never filled in from the resolved title.
export interface PublicMediaEntry {
  id: string;
  title: string;
  original_title?: string | null;
  original_language?: string | null;
  /** Same-origin cover path this archive serves, versioned; absent when the item records none. */
  cover_url?: string | null;
  format: string;
  status: "completed" | "in_progress";
  progress_units: number | null;
  progress_total: number | null;
  started_at?: string | null;
  finished_at?: string | null;
  /**
   * The calendar date (`YYYY-MM-DD`) the archive files this record under, and
   * how it was resolved: a completion, a start, or the provider's own
   * list-entry update. Omitted together when the record has no usable date.
   * `date_precision` says how much of the date the source supplied, so a month
   * or year date carries a representative first day and must never be rendered
   * as that day.
   */
  date?: string | null;
  date_basis?: PublicDateBasis | null;
  date_precision?: PublicDatePrecision | null;
}

/** Which field resolved a record's archive date. */
export type PublicDateBasis = "completed" | "started" | "list_updated";

/** How much of a date the source supplied, coarse to exact. */
export type PublicDatePrecision = "day" | "month" | "year";

/** Cover thumbnail size in CSS pixels: 3:4, so the row cannot shift. */
export const PUBLIC_COVER_WIDTH = 60;
export const PUBLIC_COVER_HEIGHT = 80;

/** The attributes a published cover thumbnail must carry. */
export interface PublicCoverImage {
  src: string;
  width: number;
  height: number;
  loading: "lazy";
  decoding: "async";
  alt: "";
}

// A row renders an img only from this record, so it cannot reach the
// browser without its size, lazy loading and empty alt (the title is
// adjacent text). A row with no cover gets null and renders the placeholder.
export function publicCoverImage(
  coverUrl?: string | null,
): PublicCoverImage | null {
  const src = coverUrl?.trim();
  if (!src) return null;
  return {
    src,
    width: PUBLIC_COVER_WIDTH,
    height: PUBLIC_COVER_HEIGHT,
    loading: "lazy",
    decoding: "async",
    alt: "",
  };
}

// The view contract the shared media list renders. The app adapts the wire
// payload into it; the list never sees raw wire fields.
export interface PublicMediaRow {
  id: string;
  title: string;
  /** The work's own title, when it differs from the resolved title. */
  originalTitle: string | null;
  /**
   * The BCP 47 language tag of `originalTitle`, for the `lang` attribute that
   * makes a screen reader pronounce it in its own language. Null when the
   * source recorded no language: an unknown language is omitted, never guessed
   * from the script.
   */
  originalLanguage: string | null;
  /** Same-origin cover the list may show; null when there is none. */
  coverUrl: string | null;
  format: string;
  status: string;
  /**
   * The counted progress as text plus the bar it draws; null when the title has
   * no counted unit. Never "0/0".
   */
  progress: PublicMediaProgress | null;
  /** Calendar date (YYYY-MM-DD) the row is filed under; null when undated. */
  date: string | null;
  /** What that date is; "Logged" marks a provider list-update, not a finish. */
  dateLabel: "Finished" | "Started" | "Logged" | null;
  /** How much of `date` the source supplied; null when the row has no date. */
  datePrecision: PublicDatePrecision | null;
  /** The date as a reader sees it: "2024-03-02", "May 2024" or "2024". */
  dateText: string | null;
  /**
   * The `<time datetime>` value. A coarse date states only the part the source
   * supplied ("2024-05", "2024"), never a day it did not.
   */
  dateTime: string | null;
  /** The heading this row groups under: "2024-05", "2024" or "undated". */
  groupKey: string;
  /** That heading's text: "May 2024", "2024" or "Date unavailable". */
  groupLabel: string;
}

/** A row's counted progress: what it says, and the bar it draws when it has one. */
export interface PublicMediaProgress {
  /** "3/12 episodes" in progress, "5 volumes read" without a total. */
  label: string;
  /** The determinate bar; null when the row draws none. */
  bar: { value: number; max: number } | null;
}
