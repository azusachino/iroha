// Pure label helpers for a dated media change — the wording Grapher's
// MediaUpdateList renders and Almanac's ledger row reuses, defined once so
// the two compositions cannot drift. DB-free and unit-testable.
import type { MediaChange } from "../../domain/media";
import { formatDateOnly } from "../../format/format";
import { mediaProgressSummary } from "../../domain/media";

/** The update's time basis, in the row's own words. */
export function mediaUpdateBasisLabel(update: MediaChange): string {
  if (update.time_basis === "provider_activity") return "Provider activity";
  if (update.time_basis === "source_date") return "Source date";
  return update.time_basis.replaceAll("_", " ");
}

/** What changed, from the change kind and whatever progress it carries. */
export function mediaUpdateLabel(update: MediaChange): string {
  const kind =
    update.change_kind === "provider_activity"
      ? "Activity recorded"
      : update.progress_percent != null || update.position != null
        ? "Reading progress"
        : update.status
          ? `Status · ${update.status.replaceAll("_", " ")}`
          : "Library updated";
  const position =
    mediaProgressSummary({
      position: update.position,
      total: update.total,
      unit: update.unit,
      status: update.status,
    })?.label ?? "";
  return [kind, position, update.note].filter(Boolean).join(" · ");
}

/** The day the update is dated to: its explicit day, else its timestamp. */
export function mediaUpdateDateLabel(update: MediaChange): string {
  return update.effective_on ?? formatDateOnly(update.effective_at);
}
