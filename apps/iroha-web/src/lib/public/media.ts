import type {
  PublicMediaEntry,
  PublicMediaRow,
} from "@iroha/shared/domain/public-media";
import { mediaProgressSummary } from "@iroha/shared/domain/media";
import { parseCalendarDate } from "@iroha/shared/format/date";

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
    const finished = parseCalendarDate(entry.finished_at);
    const started = parseCalendarDate(entry.started_at);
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
      date: finished ?? started,
      dateLabel: finished ? "Finished" : started ? "Started" : null,
    };
  });
}
