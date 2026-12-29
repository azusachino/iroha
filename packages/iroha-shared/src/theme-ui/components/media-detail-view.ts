// The media detail's shared display derivations, consumed by Grapher's and
// Almanac's compositions so both state the same facts in the same words: the
// line under the title, the progress wording, the day-by-day history and the
// related titles. DB-free and unit-testable.
import type { MediaDetail } from "../../domain/media";
import {
  effectiveTotal,
  eventUnitPrefix,
  mediaEventLabel,
  mediaTypeLabel,
} from "../../domain/media";
import { formatDateOnly } from "../../format/format";
import { mediaUpdateDateLabel } from "./media-update";

/** How many days the history shows; the page says when there are more. */
export const MEDIA_HISTORY_DAYS = 20;

const UNDATED = "Undated";

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const statusLabel = (status: string) => capitalize(status.replaceAll("_", " "));

/** "Manga · Completed · Kodansha": what the item is and where it stands. */
export function mediaDetailFacts(detail: MediaDetail): string {
  const { item } = detail;
  return [
    mediaTypeLabel(item.media_type),
    statusLabel(item.status || "untracked"),
    item.publisher,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Started 2026-12-01 · Finished 2026-12-26", from whichever is recorded. */
export function mediaDetailDates(detail: MediaDetail): string {
  const started = detail.progress?.started_on ?? detail.item.started_on;
  const finished = detail.progress?.completed_on ?? detail.item.completed_on;
  return [
    started ? `Started ${started}` : "",
    finished ? `Finished ${finished}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One line per person, their roles joined: "Aki Example (story, art)". */
export function mediaDetailCredits(detail: MediaDetail): string[] {
  const roles = new Map<string, string[]>();
  for (const { name, role } of detail.creators) {
    const label = role.replaceAll("_", " ").toLowerCase();
    roles.set(name, [...(roles.get(name) ?? []), label].filter(Boolean));
  }
  return [...roles].map(([name, list]) =>
    list.length ? `${name} (${[...new Set(list)].join(", ")})` : name,
  );
}

/** "3 / 12 episodes", or "65 chapters" when no usable total is known. */
export function mediaDetailCount(detail: MediaDetail): string {
  const position = detail.progress?.position;
  if (position == null) return "No progress recorded";
  const total = effectiveTotal(null, position, detail.progress?.total);
  const unit = detail.progress?.unit ? ` ${detail.progress.unit}` : "";
  return `${position}${total == null ? "" : ` / ${total}`}${unit}`;
}

/** The recorded percentages, oldest first so the line reads left to right. */
export function mediaPercentSeries(
  detail: MediaDetail,
): { date: string; percent: number }[] {
  return detail.events
    .filter((event) => event.progress_percent != null)
    .toSorted((a, b) => (a.event_at ?? "").localeCompare(b.event_at ?? ""))
    .map((event) => ({
      date: event.event_at ? formatDateOnly(event.event_at) : UNDATED,
      percent: event.progress_percent ?? 0,
    }));
}

// Words that only repeat what the row's own amount or rating already says.
const EVENT_WORDS: Record<string, string> = {
  progressed: "",
  rated: "",
  noted: "",
  finished: "Completed",
};
// A provider state's status is news only when it is not simply "in progress".
const STATUS_WORDS: Record<string, string> = {
  completed: "Completed",
  abandoned: "Abandoned",
  planned: "Planned",
};

type HistoryEntry = {
  word: string;
  unit?: string;
  position?: number;
  total?: number;
  progress_percent?: number;
  rating?: number;
  note?: string;
};

export interface MediaHistoryDay {
  date: string;
  /** What happened that day: "Completed · Ch 60–65 · Rated 8/10". */
  summary: string;
}

/** The day's counts, one per unit: "Ep 1–12 / 12". The providers report the
 * mark reached, so several marks in a day read as the range they span. */
function dayCounts(entries: HistoryEntry[]): string[] {
  const marks = new Map<string, { positions: number[]; totals: number[] }>();
  for (const { unit, position, total } of entries) {
    const prefix = eventUnitPrefix(unit);
    if (!prefix || position == null || !Number.isFinite(position)) continue;
    const mark = marks.get(prefix) ?? { positions: [], totals: [] };
    mark.positions.push(position);
    if (total != null) mark.totals.push(total);
    marks.set(prefix, mark);
  }
  return [...marks].map(([prefix, { positions, totals }]) => {
    const first = Math.min(...positions);
    const last = Math.max(...positions);
    const total = effectiveTotal(null, last, Math.max(0, ...totals));
    return `${prefix} ${first === last ? last : `${first}–${last}`}${
      total == null ? "" : ` / ${total}`
    }`;
  });
}

function daySummary(entries: HistoryEntry[]): string {
  const counts = dayCounts(entries);
  const percents = entries.flatMap(({ progress_percent: percent }) =>
    percent != null && Number.isFinite(percent) ? [percent] : [],
  );
  if (!counts.length && percents.length)
    counts.push(`${Math.round(Math.max(...percents))}%`);
  const facts = [
    ...entries.map((entry) => entry.word),
    ...counts,
    ...entries.map(({ rating }) =>
      rating == null ? "" : `Rated ${Number(rating.toFixed(1))}/10`,
    ),
    ...entries.map((entry) => entry.note ?? ""),
  ].filter(Boolean);
  return [...new Set(facts)].join(" · ") || "Progress recorded";
}

/**
 * One feed from the exact events and the providers' dated updates. The two
 * record the same reading from two sides, so a day is one row and a fact both
 * sides carry is said once. Newest day first, undated rows last.
 */
export function mediaHistory(detail: MediaDetail): MediaHistoryDay[] {
  const days = new Map<string, HistoryEntry[]>();
  const add = (date: string, entry: HistoryEntry) =>
    days.set(date, [...(days.get(date) ?? []), entry]);

  for (const event of detail.events)
    add(event.event_at ? formatDateOnly(event.event_at) : UNDATED, {
      ...event,
      word:
        EVENT_WORDS[event.event_type] ??
        capitalize(mediaEventLabel(event.event_type)),
    });
  for (const update of detail.updates)
    add(
      update.effective_on || update.effective_at
        ? mediaUpdateDateLabel(update)
        : UNDATED,
      { ...update, word: STATUS_WORDS[update.status ?? ""] ?? "" },
    );

  const rank = (date: string) => (date === UNDATED ? "" : date);
  return [...days]
    .sort(([a], [b]) => rank(b).localeCompare(rank(a)))
    .map(([date, entries]) => ({ date, summary: daySummary(entries) }));
}

/** Where the history came from: "8 events · 10 provider updates". */
export function mediaHistorySources(detail: MediaDetail): string {
  const count = (value: number, noun: string) =>
    value ? `${value} ${noun}${value === 1 ? "" : "s"}` : "";
  return [
    count(detail.events.length, "event"),
    count(detail.updates.length, "provider update"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface MediaRelatedTitle {
  id: string;
  href: string;
  title: string;
  detail: string;
}

/** The related titles as links, each with how it relates and what it is. */
export function mediaRelatedTitles(detail: MediaDetail): MediaRelatedTitle[] {
  return detail.relations.map((relation) => ({
    id: relation.id,
    href: `/library/${relation.related_item_id}`,
    title: relation.related_title,
    // The type names the target's role seen from this item; read from the
    // other end it would say the opposite, so an incoming one stays neutral.
    detail: [
      relation.direction === "outgoing"
        ? statusLabel(relation.relation_type.toLowerCase())
        : "Related",
      mediaTypeLabel(relation.related_type),
    ].join(" · "),
  }));
}
