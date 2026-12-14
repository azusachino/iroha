import type { MediaHomeEvent } from "./media-types";

export * from "./media-types";

// The original title is a work fact served beside the item's display title. It
// earns a second line only when it says something the display title does not.
export function secondaryOriginalTitle(
  displayTitle: string,
  originalTitle?: string,
): string {
  const original = originalTitle?.trim() ?? "";
  return original !== "" && original !== displayTitle ? original : "";
}

const TYPE_LABELS: Record<string, string> = {
  anime_season: "Anime",
  movie: "Movie",
  ona: "ONA",
  ova: "OVA",
  special: "Special",
  manga: "Manga",
  one_shot: "One-shot",
  light_novel: "Light novel",
  book: "Book",
  game: "Game",
  real: "Live action",
  music: "Music",
};

export function mediaTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.replaceAll("_", " ");
}

export function mediaEventLabel(eventType: string): string {
  return eventType.replaceAll("_", " ");
}

export function formatReadingDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${mins}m read`;
  }
  return `${mins}m read`;
}

// The counted units a progress event really carries (apps/iroha-providers/anilist
// and bangumi send "episodes", "chapters" and "volumes"; a source that knows no
// count sends none), in the short form a Today row or an event log has room for.
const EVENT_UNIT_PREFIXES: Record<string, string> = {
  episode: "Ep",
  episodes: "Ep",
  chapter: "Ch",
  chapters: "Ch",
  volume: "Vol",
  volumes: "Vol",
};

function eventUnitPrefix(unit?: string | null): string | null {
  const key = unit?.trim().toLowerCase() ?? "";
  return EVENT_UNIT_PREFIXES[key] ?? null;
}

/**
 * The fields that say how far an event got: both `MediaEvent` and
 * `MediaHomeEvent` carry them, so the wording serves the event log and Today's
 * evidence column from one definition.
 */
export type MediaEventAmount = {
  unit?: string;
  position?: number;
  total?: number;
  progress_percent?: number;
};

/**
 * How far one event got, in the words its own fields support: "Ep 5 / 12" for a
 * count with a total, "Ep 5" for one without, "Ch 120", "Vol 3", or "42%"
 * when only a percent was recorded. Null when the event carries no amount at
 * all, so each caller keeps its own fallback wording rather than a bare number
 * that says nothing.
 */
export function mediaEventProgress(
  event: MediaEventAmount,
): string | null {
  const position = event.position;
  const prefix = eventUnitPrefix(event.unit);
  if (prefix && position != null && Number.isFinite(position)) {
    const total = event.total;
    const known =
      total != null && Number.isFinite(total) && total > 0 ? total : null;
    return known == null
      ? `${prefix} ${position}`
      : `${prefix} ${position} / ${known}`;
  }
  if (event.progress_percent != null && Number.isFinite(event.progress_percent))
    return `${Math.round(event.progress_percent)}%`;
  return null;
}

/**
 * What one event says in a log row: a progressed event says how far it got, and
 * says "Progressed" when it recorded no amount; every other event says its own
 * type.
 */
export function mediaEventWording(
  event: MediaEventAmount & { event_type: string },
): string {
  if (event.event_type !== "progressed")
    return mediaEventLabel(event.event_type);
  return mediaEventProgress(event) ?? "Progressed";
}

export function mediaEventVerb(event: MediaHomeEvent): string {
  if (event.note) return event.note;
  if (event.rating != null) return "Rated";
  if (
    event.event_type === "finished" ||
    event.event_type === "completed" ||
    (event.progress_percent != null && event.progress_percent >= 100)
  )
    return "Finished";
  if (event.position != null || event.progress_percent != null)
    return mediaEventProgress(event) ?? "Progressed";
  return "Updated library";
}

const EPISODE_COUNTED_TYPES = new Set([
  "anime_season",
  "movie",
  "ona",
  "ova",
  "special",
]);
const CHAPTER_COUNTED_TYPES = new Set([
  "manga",
  "one_shot",
  "light_novel",
  "book",
]);

export function cleanDescription(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/?(i|b|em|strong)>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function mediaWorkTotal(
  mediaType?: string | null,
  episodeCount?: number | null,
  chapterCount?: number | null,
): number | undefined {
  if (mediaType && EPISODE_COUNTED_TYPES.has(mediaType)) {
    return episodeCount ?? undefined;
  }
  if (mediaType && CHAPTER_COUNTED_TYPES.has(mediaType)) {
    return chapterCount ?? undefined;
  }
  return undefined;
}

export function mediaTypeFamily(type: string): string {
  if (["manga", "one_shot", "light_novel", "novel"].includes(type))
    return "Manga & light novels";
  if (type === "book") return "Books";
  if (["anime_season", "movie", "ona", "ova", "special"].includes(type))
    return "Anime";
  if (type === "game") return "Games";
  return "Other";
}

// Category color is semantic and intentionally shared by charts and cards so
// a media family never changes meaning between the aggregate and evidence
// layers. Text labels remain present for non-color access.
export function mediaTypeColor(type: string): string {
  const family = mediaTypeFamily(type);
  if (family === "Anime") return "var(--mark-teal)";
  if (family === "Manga & light novels") return "var(--mark-magenta)";
  if (family === "Books") return "var(--mark-violet)";
  if (family === "Games") return "var(--mark-amber)";
  return "var(--text-muted)";
}

const DASH = "—";

function effectiveTotal(
  status?: string | null,
  position?: number | null,
  total?: number | null,
  workTotal?: number | null,
): number | undefined {
  if (total != null && Number.isFinite(total) && total > 0) return total;
  if (
    status === "completed" &&
    position != null &&
    Number.isFinite(position) &&
    position > 0
  ) {
    return position;
  }
  if (workTotal != null && Number.isFinite(workTotal) && workTotal > 0) {
    return workTotal;
  }
  return undefined;
}

export function formatProgressCount(
  position?: number | null,
  total?: number | null,
  unit?: string | null,
  status?: string | null,
  workTotal?: number | null,
): string {
  if (position == null || !Number.isFinite(position)) return DASH;
  const suffix = unit ? ` ${unit}` : "";
  const knownTotal = effectiveTotal(status, position, total, workTotal);
  if (knownTotal != null) return `${position}/${knownTotal}${suffix}`;
  return `${position}${suffix}`;
}

/** The verb a counted unit is consumed with, when the medium has one. */
export function mediaProgressVerb(mediaType?: string | null): string | null {
  const family = mediaTypeFamily(mediaType ?? "");
  if (family === "Anime") return "watched";
  if (family === "Manga & light novels" || family === "Books") return "read";
  return null;
}

/**
 * The unit a count is expressed in: the unit the progress record carries, else
 * the count the item's own format keeps (an anime season stores episodes, a
 * manga stores volumes). Null when neither names one, so nothing is invented.
 */
export function mediaProgressUnit(
  mediaType?: string | null,
  unit?: string | null,
): string | null {
  const recorded = unit?.trim();
  if (recorded) return recorded;
  const family = mediaTypeFamily(mediaType ?? "");
  if (family === "Anime") return "episodes";
  if (family === "Manga & light novels") return "volumes";
  return null;
}

/** A counted progress ready to render: its text and, when it has one, its bar. */
export interface MediaProgressSummary {
  /** "3/12 episodes" in progress with a total, "5 volumes read" without one, "28/28" completed. */
  label: string;
  /** The determinate bar to draw; null draws none (completed, or no known total). */
  bar: { value: number; max: number } | null;
}

export interface MediaProgressInput {
  position?: number | null;
  total?: number | null;
  unit?: string | null;
  status?: string | null;
  mediaType?: string | null;
  workTotal?: number | null;
}

/**
 * The counted progress of one row, so every surface states it the same way: an
 * in-progress count with a known total reads "3/12 episodes" and earns a bar, a
 * count without a total says what was consumed in words ("5 volumes read") and
 * earns none, and a finished row keeps its bare done/all count.
 */
export function mediaProgressSummary(
  input: MediaProgressInput,
): MediaProgressSummary | null {
  const { position, status, mediaType } = input;
  if (position == null || !Number.isFinite(position) || position <= 0)
    return null;
  const recordedUnit = input.unit?.trim() || null;
  const unit = mediaProgressUnit(mediaType, recordedUnit);
  const knownTotal = effectiveTotal(
    status,
    position,
    input.total,
    input.workTotal,
  );
  if (knownTotal == null) {
    const label = formatProgressCount(position, null, unit);
    const verb = mediaProgressVerb(mediaType);
    return { label: verb ? `${label} ${verb}` : label, bar: null };
  }
  if (status === "completed") {
    // A finished row keeps the bare done/all count it has always shown; only a
    // count still in progress earns the unit and the bar.
    return {
      label: formatProgressCount(position, knownTotal, recordedUnit),
      bar: null,
    };
  }
  const suffix = unit ? ` ${unit}` : "";
  return {
    label: `${position}/${knownTotal}${suffix}`,
    bar: { value: position, max: knownTotal },
  };
}

export function progressPercent(
  status?: string | null,
  position?: number | null,
  total?: number | null,
  percent?: number | null,
  workTotal?: number | null,
): number {
  if (percent != null && Number.isFinite(percent)) {
    return Math.min(100, Math.max(0, percent));
  }
  const knownTotal = effectiveTotal(status, position, total, workTotal);
  if (position != null && Number.isFinite(position) && knownTotal != null) {
    return Math.min(100, Math.max(0, (position / knownTotal) * 100));
  }
  return 0;
}
