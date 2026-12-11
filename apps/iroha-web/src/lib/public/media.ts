import type {
  PublicDateBasis,
  PublicDatePrecision,
  PublicMediaEntry,
  PublicMediaRow,
} from "@iroha/shared/domain/public-media";
import { mediaProgressSummary } from "@iroha/shared/domain/media";
import { parseCalendarDate } from "@iroha/shared/format/date";
import { formatMonth } from "@iroha/shared/format/month";

const FORMAT_LABELS: Record<string, string> = {
  anime_season: "Anime season",
  movie: "Movie",
  game: "Game",
  ova: "OVA",
  ona: "ONA",
};

const STATUS_LABELS: Record<string, string> = {
  completed: "Completed",
  in_progress: "In progress",
};

// What the row's date is. "Logged" is the archive's own word for the provider's
// list-entry update time: it is when the entry was recorded, not when the owner
// finished or started the work, so it must not borrow either label.
const DATE_LABELS: Record<PublicDateBasis, PublicMediaRow["dateLabel"]> = {
  completed: "Finished",
  started: "Started",
  list_updated: "Logged",
};

// The undated bucket's own heading: it is the absence of a date, not a period.
const UNDATED_HEADING = "Date unavailable";

/** The date a row is filed under, with the basis and precision behind it. */
interface FiledDate {
  date: string;
  basis: PublicDateBasis;
  precision: PublicDatePrecision;
}

/**
 * Resolve the date and its meaning from the wire payload. A payload from before
 * the archive published the basis still dates a row by its day-precision finish
 * or start; nothing coarse is inferred from those fields, so an old payload can
 * never read as a month or year date it did not state.
 */
function filedDate(entry: PublicMediaEntry): FiledDate | null {
  const date = parseCalendarDate(entry.date);
  const precision = entry.date_precision ?? null;
  const basis = entry.date_basis ?? null;
  if (date && precision && basis) return { date, basis, precision };
  const finished = parseCalendarDate(entry.finished_at);
  if (finished) return { date: finished, basis: "completed", precision: "day" };
  const started = parseCalendarDate(entry.started_at);
  if (started) return { date: started, basis: "started", precision: "day" };
  return null;
}

/** The date text a reader sees: a coarse date never shows an invented day. */
function dateText(filed: FiledDate): string {
  if (filed.precision === "year") return filed.date.slice(0, 4);
  if (filed.precision === "month") return formatMonth(filed.date.slice(0, 7));
  return filed.date;
}

/** The `<time datetime>` value, cut to the part the source supplied. */
function dateTime(filed: FiledDate): string {
  if (filed.precision === "year") return filed.date.slice(0, 4);
  if (filed.precision === "month") return filed.date.slice(0, 7);
  return filed.date;
}

/**
 * The heading a row groups under. A year date is its own year heading; a month
 * date and a day date share a month heading, so one month never splits in two.
 */
function group(filed: FiledDate | null): { key: string; label: string } {
  if (!filed) return { key: "undated", label: UNDATED_HEADING };
  if (filed.precision === "year") {
    const year = filed.date.slice(0, 4);
    return { key: year, label: year };
  }
  const month = filed.date.slice(0, 7);
  return { key: month, label: formatMonth(month) };
}

function titleCase(value: string): string {
  const words = value.replaceAll("_", " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Unknown";
}

/** A recorded BCP 47 language tag, or null when it is absent or malformed. */
export function languageTagOf(
  language: string | null | undefined,
): string | null {
  const value = language?.trim();
  if (!value) return null;
  return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value) ? value : null;
}

/** The work's own title, or null when it is absent or is the resolved title. */
export function originalTitleOf(
  original: string | null | undefined,
  resolved: string,
): string | null {
  const value = original?.trim();
  if (!value || value === resolved.trim()) return null;
  return value;
}

/** Adapt the public wire payload into the shared media list contract. */
export function toMediaRows(entries: PublicMediaEntry[]): PublicMediaRow[] {
  return entries.map((entry) => {
    const filed = filedDate(entry);
    const heading = group(filed);
    const originalTitle = originalTitleOf(entry.original_title, entry.title);
    return {
      id: entry.id,
      title: entry.title,
      originalTitle,
      // The language describes the original title, so it is only carried when
      // that title is actually rendered.
      originalLanguage: originalTitle
        ? languageTagOf(entry.original_language)
        : null,
      coverUrl: entry.cover_url?.trim() || null,
      format: FORMAT_LABELS[entry.format] ?? titleCase(entry.format),
      status: STATUS_LABELS[entry.status] ?? titleCase(entry.status),
      // The wire carries the count, not the unit: the item's own format names
      // it (an anime counts episodes, a manga counts volumes).
      progress: mediaProgressSummary({
        position: entry.progress_units,
        total: entry.progress_total,
        status: entry.status,
        mediaType: entry.format,
      }),
      date: filed?.date ?? null,
      dateLabel: filed ? DATE_LABELS[filed.basis] : null,
      datePrecision: filed?.precision ?? null,
      dateText: filed ? dateText(filed) : null,
      dateTime: filed ? dateTime(filed) : null,
      groupKey: heading.key,
      groupLabel: heading.label,
    };
  });
}
