import { expect, test } from "@playwright/test";
import { installPatternsFixtures } from "./patterns-fixtures";
import type { DailyRing } from "../src/lib/api";

const ring = (overrides: Partial<DailyRing> = {}): DailyRing => ({
  move_kcal: 100,
  move_goal_kcal: 0,
  move_goal_source: "none",
  exercise_min: 10,
  exercise_goal_min: 0,
  exercise_goal_source: "none",
  stand_hours: 4,
  stand_goal_hours: 0,
  stand_goal_source: "none",
  ...overrides,
});

const row = (day: string, settings: Partial<DailyRing> = {}) => ({
  id: `synthetic-${day}`,
  day,
  ring: ring(settings),
  source: "synthetic",
});

const carriedGoal = {
  move_goal_kcal: 300,
  move_goal_source: "carried" as const,
  move_goal_as_of: "2026-09-10",
  exercise_goal_min: 30,
  exercise_goal_source: "carried" as const,
  exercise_goal_as_of: "2026-09-10",
  stand_goal_hours: 10,
  stand_goal_source: "carried" as const,
  stand_goal_as_of: "2026-09-10",
};

test("Patterns draws a carried goal beside its recorded value", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily?**", async (route) => {
    const limit = new URL(route.request().url()).searchParams.get("limit");
    if (limit !== "1") return route.fallback();
    return route.fulfill({
      json: {
        items: [row("2026-09-14", carriedGoal)],
        has_more: false,
        next_cursor: null,
      },
    });
  });
  await page.goto("/patterns");
  const gauge = page.getByRole("img", { name: "Activity rings" });
  await expect(gauge.locator("circle.arc")).toHaveCount(3);
  const arcs = await gauge
    .locator("circle.arc")
    .evaluateAll((nodes) =>
      nodes.map((node) => parseFloat(getComputedStyle(node).strokeDasharray)),
    );
  expect(arcs.every((value) => value > 0)).toBe(true);
  // The provenance line is gone (owner decision 2026-12-15, with the
  // ADR-0014 amendment): the legend states the value and the goal only.
  await expect(page.getByText(/goal from/i)).toHaveCount(0);
  await expect(page.getByText("/300 kcal")).toBeVisible();
  await expect(page.getByText("/30 min")).toBeVisible();
  await expect(page.getByText("/10 h")).toBeVisible();
  await expect(page.getByText(/Missing goals last recorded/)).toHaveCount(0);
});

test("Patterns draws a goal-less day against its 28-day median", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily?**", async (route) => {
    const limit = new URL(route.request().url()).searchParams.get("limit");
    if (limit !== "1") return route.fallback();
    return route.fulfill({
      json: {
        items: [
          row("2026-09-14", {
            move_goal_source: "baseline",
            move_baseline_kcal: 120,
            exercise_goal_source: "baseline",
            exercise_baseline_min: 8,
            stand_goal_source: "baseline",
            stand_baseline_hours: 5,
          }),
        ],
        has_more: false,
        next_cursor: null,
      },
    });
  });
  await page.goto("/patterns");
  const gauge = page.getByRole("img", { name: "Activity rings" });
  await expect(gauge.locator("circle.arc")).toHaveCount(3);
  const arcs = await gauge
    .locator("circle.arc")
    .evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).strokeDasharray),
    );
  for (const dash of arcs) {
    // A value-only arc is segmented, so the dash list is not a single
    // "length 100" pair.
    expect(dash.trim().split(/\s+/).length).toBeGreaterThan(2);
    expect(parseFloat(dash)).toBeGreaterThan(0);
  }
  await expect(
    page.getByText("no goal recorded · vs your 28-day median 120 kcal"),
  ).toBeVisible();
});

test("Patterns says plainly when there is no goal and no history", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily?**", async (route) => {
    const limit = new URL(route.request().url()).searchParams.get("limit");
    if (limit !== "1") return route.fallback();
    return route.fulfill({
      json: {
        items: [row("2026-09-14")],
        has_more: false,
        next_cursor: null,
      },
    });
  });
  await page.goto("/patterns");
  const gauge = page.getByRole("img", { name: "Activity rings" });
  await expect(gauge).toBeVisible();
  await expect(gauge.locator("circle.arc")).toHaveCount(0);
  await expect(
    page.getByText(/no goal recorded · no recent history/),
  ).toHaveCount(3);
  await expect(page.getByText(/goal unavailable/)).toHaveCount(0);
});
