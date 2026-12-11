import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalSport, isDistanceSport, sportColor, sportLabel } from "./sport";
import { sportIcon } from "./sport-icons";

// Gym, cardio-machine and snow sports the owner records, with the stored sport
// slug the Go taxonomy (apps/iroha-core/i18n/activity_taxonomy.go) keeps as the
// identity. A workout of one of these types must render as itself, never as a
// raw slug or the generic fallback.
const GYM_SPORTS: [slug: string, label: string][] = [
  ["elliptical", "Elliptical"],
  ["rowing", "Rowing"],
  ["cardio_dance", "Cardio Dance"],
  ["snow_sports", "Snow Sports"],
  ["snowboarding", "Snowboarding"],
  ["stair_climbing", "Stair Climbing"],
  ["step_training", "Step Training"],
  ["mixed_cardio", "Mixed Cardio"],
  ["core_training", "Core Training"],
  ["cross_training", "Cross Training"],
  ["flexibility", "Flexibility"],
  ["cooldown", "Cooldown"],
  ["pilates", "Pilates"],
  ["jump_rope", "Jump Rope"],
  ["kickboxing", "Kickboxing"],
  ["boxing", "Boxing"],
  ["preparation_and_recovery", "Preparation and Recovery"],
];

const palette = readFileSync(
  new URL("../theme/palette.css", import.meta.url),
  "utf8",
);

describe("gym sport identity", () => {
  it("gives every gym sport its own label, colour and icon", () => {
    for (const [slug, label] of GYM_SPORTS) {
      expect(sportLabel(slug), slug).toBe(label);
      expect(sportLabel(slug), slug).not.toBe(slug);
      expect(canonicalSport(slug), slug).toBe(slug);
      // A distinct mark, not the generic fallback: the identity is the slug, so
      // this fails if any new sport falls through to --sport-other.
      expect(sportColor(slug), slug).toBe(`var(--sport-${slug})`);
      expect(sportIcon(slug), slug).toBeDefined();
      expect(sportIcon(slug), slug).not.toBe(sportIcon("other"));
      // A colour the palette never declares resolves to nothing in the browser,
      // so the badge would render untinted.
      expect(palette, slug).toContain(`--sport-${slug}:`);
    }
  });

  it("keeps one colour per sport", () => {
    const colors = new Set(GYM_SPORTS.map(([slug]) => sportColor(slug)));
    expect(colors.size).toBe(GYM_SPORTS.length);
  });

  it("recognizes a PascalCase provider label as the same sport", () => {
    expect(canonicalSport("CardioDance")).toBe("cardio_dance");
    expect(canonicalSport("PreparationAndRecovery")).toBe(
      "preparation_and_recovery",
    );
  });

  it("does not call gym sports distance sports", () => {
    // The archive counts a missing distance only for sports that carry one;
    // "not the generic fallback" is not the same question.
    for (const [slug] of GYM_SPORTS) {
      expect(isDistanceSport(slug), slug).toBe(false);
    }
    for (const slug of ["run", "walk", "hike", "ride", "swim"]) {
      expect(isDistanceSport(slug), slug).toBe(true);
    }
    expect(isDistanceSport("fitness_gaming")).toBe(false);
  });
});
