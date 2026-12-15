// One definition of the Media compositions' display derivations, shared by
// Grapher's tiles and Almanac's ruled figures: the filter vocabularies
// MediaHeader renders (so both languages show the same options under the
// same names), the library summary's figures and its empty-statuses note,
// and the detail's provenance rows. Neither composition re-derives them,
// so the two renderings cannot disagree about a record.

import type {
  MediaAggregates,
  MediaDetail,
  MediaScoreBucket,
} from "../../domain/media";

/** The family tabs' options, in reading order, with Grapher's labels. */
export const MEDIA_FAMILY_FILTERS = [
  { value: "", label: "All" },
  { value: "anime", label: "Anime" },
  { value: "manga_book", label: "Manga & light novels" },
  { value: "book", label: "Books" },
  { value: "game", label: "Games" },
] as const;

/** The status filter's options, in reading order, with Grapher's labels. */
export const MEDIA_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "planned", label: "Planned" },
  { value: "abandoned", label: "Abandoned" },
] as const;

export interface MediaSummaryInput {
  aggregates: MediaAggregates | null;
  aggregatesReady: boolean;
  scores: MediaScoreBucket[];
  currentCompletedCount: number | null;
  activeCount: number | null;
  activeScope: string;
  completedYear: string;
}

/** One figure beside the library's title count: a label, its value and, when
 * the facet is narrowed, what was observed. */
export interface MediaSummaryItem {
  label: string;
  value: string;
  detail?: string;
}

/** The library summary's secondary figures — completed, in progress, average
 * score, this year — in Grapher's reading order and wording, empty entries
 * dropped the same way the focal band drops them. */
export function mediaSummaryFigures(
  input: MediaSummaryInput,
): MediaSummaryItem[] {
  const { aggregates, aggregatesReady, scores } = input;
  const list: MediaSummaryItem[] = [];
  if (
    aggregatesReady &&
    input.currentCompletedCount != null &&
    input.currentCompletedCount > 0
  ) {
    list.push({
      label: "Completed",
      value: String(input.currentCompletedCount),
    });
  }
  if (input.activeCount != null && input.activeCount > 0) {
    list.push({
      label: "In progress",
      value: String(input.activeCount),
      detail: input.activeScope
        ? `Observed facet: ${input.activeScope}`
        : undefined,
    });
  }
  if (aggregatesReady && aggregates && scores.length > 0) {
    list.push({
      label: "Average score",
      value: aggregates.totals.average_rating.toFixed(1),
    });
  }
  if (
    aggregatesReady &&
    aggregates &&
    aggregates.totals.this_year_completed > 0
  ) {
    list.push({
      label: "This year",
      value: String(aggregates.totals.this_year_completed),
    });
  }
  return list.slice(0, 3);
}

/** What the summary's statuses are missing, in the focal band's wording; a
 * figure the library cannot support is said, never drawn as a blank. */
export function mediaEmptyStatusesNote(input: MediaSummaryInput): string {
  const { aggregates, aggregatesReady, scores } = input;
  if (!aggregatesReady) {
    return "Status counts unavailable until library totals load.";
  }
  const missing: string[] = [];
  if (
    input.currentCompletedCount == null ||
    input.currentCompletedCount === 0
  ) {
    missing.push("no completions");
  }
  if (!aggregates || aggregates.totals.this_year_completed === 0) {
    missing.push("none completed this year");
  }
  if (input.activeCount === 0) {
    missing.push("none in progress");
  }
  if (!scores.length) {
    missing.push("no ratings recorded");
  }
  return missing.length ? `Empty statuses: ${missing.join(" · ")}` : "";
}

/** The detail's provenance rows — people, relations, events, provider
 * updates — plus the work kind, with zero-count rows dropped. */
export function mediaProvenanceRows(detail: MediaDetail): {
  label: string;
  value: string;
}[] {
  return [
    { label: "People", value: String(detail.creators.length) },
    { label: "Relations", value: String(detail.relations.length) },
    { label: "Events", value: String(detail.events.length) },
    { label: "Provider updates", value: String(detail.updates.length) },
  ]
    .filter((row) => row.value !== "0")
    .concat([{ label: "Work kind", value: detail.work.work_kind }]);
}
