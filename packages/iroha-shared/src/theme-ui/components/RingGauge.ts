import type { DailyRing } from "../../domain/daily";
import type { ActivityRing } from "../../view-contracts/daily-view";

// The canonical three-ring composition: Apple's Move/Exercise/Stand trio,
// their MARK-tier colours, and the provenance each ring's goal carries. One
// definition, so Today and Patterns cannot drift apart.
export function activityRings(ring: DailyRing): ActivityRing[] {
  return [
    {
      label: "Move",
      value: ring.move_kcal,
      goal: ring.move_goal_kcal,
      unit: "kcal",
      color: "var(--ring-move)",
      source: ring.move_goal_source,
      goalAsOf: ring.move_goal_as_of ?? null,
      baseline: ring.move_baseline_kcal ?? null,
    },
    {
      label: "Exercise",
      value: ring.exercise_min,
      goal: ring.exercise_goal_min,
      unit: "min",
      color: "var(--ring-exercise)",
      source: ring.exercise_goal_source,
      goalAsOf: ring.exercise_goal_as_of ?? null,
      baseline: ring.exercise_baseline_min ?? null,
    },
    {
      label: "Stand",
      value: ring.stand_hours,
      goal: ring.stand_goal_hours,
      unit: "h",
      color: "var(--ring-stand)",
      source: ring.stand_goal_source,
      goalAsOf: ring.stand_goal_as_of ?? null,
      baseline: ring.stand_baseline_hours ?? null,
    },
  ];
}

// How a ring is drawn: against its goal, against a trailing median when no
// goal was ever recorded, or not at all pending history. A value-only ring is
// an inference, so it must not read as a measured goal.
export type RingMode = "goal" | "baseline" | "none";

export interface RingShape {
  mode: RingMode;
  pct: number;
  closed: boolean;
  // The arc's dash list, or null for a solid arc.
  dash: string | null;
}

// ringShape resolves one ring's geometry. Arc length is normalized to a
// pathLength of 100, so a percentage is also a dash length.
export function ringShape(ring: ActivityRing): RingShape {
  const goal = Number.isFinite(ring.goal) && ring.goal > 0 ? ring.goal : 0;
  const baseline =
    ring.baseline != null && Number.isFinite(ring.baseline) && ring.baseline > 0
      ? ring.baseline
      : 0;
  const mode: RingMode = goal > 0 ? "goal" : baseline > 0 ? "baseline" : "none";
  const reference = mode === "goal" ? goal : baseline;
  const value = Number.isFinite(ring.value) ? ring.value : 0;
  const pct =
    mode === "none" || reference <= 0
      ? 0
      : Math.min(100, Math.max(0, (value / reference) * 100));
  return {
    mode,
    pct,
    // A baseline never closes a ring: a median is a habit reference, not a goal.
    closed: mode === "goal" && pct >= 100,
    dash: mode === "baseline" ? segmentedDash(pct) : null,
  };
}

// segmentedDash draws a value-only arc as dashes. The dash list must sum to
// exactly 100 (one full circumference at pathLength 100) or the pattern would
// wrap and repaint the arc's start; it ends with one long gap so no dash is
// painted past the value. Dash pattern, not colour alone, is what separates a
// baseline arc from a goal arc.
export function segmentedDash(pct: number): string {
  const on = 1.6;
  const off = 1.6;
  const period = on + off;
  const bounded = Math.min(100, Math.max(0, pct));
  const segments: string[] = [];
  let consumed = 0;
  // Alternation is by list index: an even index paints, an odd index is a gap,
  // which is why the closing gap is always the entry after one final dash.
  while (consumed + period <= bounded) {
    segments.push(fixed(on), fixed(off));
    consumed += period;
  }
  segments.push(fixed(bounded - consumed));
  segments.push(fixed(100 - bounded));
  return segments.join(" ");
}

function fixed(value: number): string {
  return String(Math.round(value * 100) / 100);
}
