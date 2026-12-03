import type {
  PublicMediaEntry,
  PublicMediaRow,
} from "@iroha/shared/domain/public-media";

const FORMAT_LABELS: Record<string, string> = {
  anime_season: "Anime season",
  movie: "Movie",
  game: "Game",
};

const STATUS_LABELS: Record<string, string> = {
  completed: "Completed",
  in_progress: "In progress",
};

function titleCase(value: string): string {
  const words = value.replaceAll("_", " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Unknown";
}

/** `12/24` with both, `12` with only units, null when there is no unit. */
export function formatMediaProgress(
  units: number | null | undefined,
  total: number | null | undefined,
): string | null {
  if (units == null || !Number.isFinite(units)) return null;
  if (total != null && Number.isFinite(total) && total > 0)
    return `${units}/${total}`;
  return units > 0 ? String(units) : null;
}

function calendarDate(value: string | null | undefined): string | null {
  const date = value?.slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
    ? null
    : date;
}

/** Adapt the public wire payload into the shared media list contract. */
export function toMediaRows(entries: PublicMediaEntry[]): PublicMediaRow[] {
  return entries.map((entry) => {
    const finished = calendarDate(entry.finished_at);
    const started = calendarDate(entry.started_at);
    return {
      id: entry.id,
      title: entry.title,
      format: FORMAT_LABELS[entry.format] ?? titleCase(entry.format),
      status: STATUS_LABELS[entry.status] ?? titleCase(entry.status),
      progress: formatMediaProgress(entry.progress_units, entry.progress_total),
      date: finished ?? started,
      dateLabel: finished ? "Finished" : started ? "Started" : null,
    };
  });
}
