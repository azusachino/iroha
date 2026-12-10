import { formatSport } from "../format/format";

// Gym, cardio-machine and snow sport identities. The Go activity taxonomy
// (apps/iroha-core/i18n/activity_taxonomy.go) owns this vocabulary and keeps the
// slug as the stored sport identity, so --sport-<slug> in shared
// theme/palette.css is the one place each sport's mark lives.
const SPORT_SLUGS = new Set([
  "elliptical",
  "rowing",
  "cardio_dance",
  "snow_sports",
  "snowboarding",
  "stair_climbing",
  "step_training",
  "mixed_cardio",
  "core_training",
  "cross_training",
  "flexibility",
  "cooldown",
  "pilates",
  "jump_rope",
  "kickboxing",
  "boxing",
  "preparation_and_recovery",
]);

// Sports whose records carry a distance. Deliberately not "canonicalSport is not
// other": a gym sport has its own identity without being a distance sport.
const DISTANCE_SPORTS = new Set(["run", "walk", "hike", "ride", "swim"]);

// sportSlug reduces a stored slug or a provider label ("CardioDance") to the
// taxonomy identity spelling.
function sportSlug(sport?: string | null): string {
  return (sport ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// The canonical key behind --sport-<key> in shared theme/palette.css.
// sportColor/sportColorVar both resolve through this so a new caller (e.g.
// domain/sport-icons.ts) matches sport_type strings the same way the
// existing badge coloring already does, instead of a second guess at it.
export function canonicalSport(sport?: string | null): string {
  const normalized = sportSlug(sport);
  if (SPORT_SLUGS.has(normalized)) return normalized;
  if (normalized.includes("run")) return "run";
  if (normalized.includes("walk")) return "walk";
  if (normalized.includes("hik")) return "hike";
  if (normalized.includes("swim")) return "swim";
  if (
    normalized.includes("ride") ||
    normalized.includes("cycl") ||
    normalized.includes("bik")
  ) {
    return "ride";
  }
  return "other";
}

export function sportColor(sport?: string | null): string {
  return `var(--sport-${canonicalSport(sport)})`;
}

// Bare custom-property name (no var() wrapper), for consumers like
// PanelRow.colorVar that resolve it themselves.
export function sportColorVar(sport?: string | null): string {
  return `--sport-${canonicalSport(sport)}`;
}

export function sportLabel(sport?: string | null): string {
  return formatSport(sport ?? undefined);
}

export function isSwimming(sport?: string | null): boolean {
  return sportSlug(sport).includes("swim");
}

export function isDistanceSport(sport?: string | null): boolean {
  return DISTANCE_SPORTS.has(canonicalSport(sport));
}
