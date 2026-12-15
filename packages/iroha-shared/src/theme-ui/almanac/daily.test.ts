import { describe, expect, it } from "vitest";
import type { ActivityRing } from "../../view-contracts/daily-view";
import { ringShape } from "../components/RingGauge";
import { ringLegend } from "./daily";

function ring(overrides: Partial<ActivityRing> = {}): ActivityRing {
  return {
    label: "Move",
    value: 512,
    goal: 600,
    unit: "kcal",
    color: "var(--ring-move)",
    source: "recorded",
    goalAsOf: null,
    baseline: null,
    ...overrides,
  };
}

describe("almanac ring legend", () => {
  it("words a goal, a carried goal and a median through the shared helpers", () => {
    const shaped = ringShape(ring());
    expect(ringLegend(ring(), shaped)).toEqual({
      value: "512",
      reference: "/600 kcal",
      met: false,
    });
    const carried = ringShape(
      ring({ goalAsOf: "2026-09-10", value: 600, goal: 300 }),
    );
    expect(ringLegend(ring({ goalAsOf: "2026-09-10", value: 600, goal: 300 }), carried)).toEqual({
      value: "600",
      reference: "/300 kcal · goal from Sep 10",
      met: true,
    });
    const median = ringShape(
      ring({ goal: 0, source: "none", baseline: 120 }),
    );
    expect(ringLegend(ring({ goal: 0, source: "none", baseline: 120 }), median)).toEqual({
      value: "512",
      reference: "kcal · no goal recorded · vs your 28-day median 120 kcal",
      met: false,
    });
    const bare = ringShape(ring({ goal: 0, source: "none" }));
    expect(ringLegend(ring({ goal: 0, source: "none" }), bare).reference).toBe(
      "kcal · no goal recorded · no recent history",
    );
  });
});
