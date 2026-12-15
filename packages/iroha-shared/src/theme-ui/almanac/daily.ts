// Almanac's own Daily presentation helper: the ring legend's value /
// reference / met triple, as the ruled legend beside the rings block draws
// it. The wording and the number formatting are the shared Daily helpers —
// the legend restates the shared gauge's provenance line (goal, carried
// date, 28-day median) through them rather than copying it — so a reader
// switching languages loses no fact; only this presentation triple is
// Almanac's.
import type { ActivityRing } from "../../view-contracts/daily-view";
import { figureValue, ringDetail } from "../components/daily-view-helpers";
import type { RingShape } from "../components/RingGauge";

export interface RingLegend {
  /** The ring's value, grouped. */
  value: string;
  /** What the value was judged against, in the gauge's own wording. */
  reference: string;
  /** Whether the goal ring closed. */
  met: boolean;
}

/** A ring legend's line for the rings block's ruled legend: the value and
 * the provenance the shared shaping establishes. */
export function ringLegend(ring: ActivityRing, shape: RingShape): RingLegend {
  return {
    value: figureValue(ring.value),
    reference: ringDetail(ring, shape.mode),
    met: shape.closed,
  };
}
