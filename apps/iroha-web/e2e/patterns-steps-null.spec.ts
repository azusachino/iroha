import { expect, test } from "@playwright/test";
import { installPatternsFixtures } from "./patterns-fixtures";
import { useDesignLanguage } from "./design-language";

// These specs pin Grapher's markup; Almanac is the default (ADR 0014).
test.beforeEach(({ page }) => useDesignLanguage(page, "grapher"));

// Base 515c816d's focal band, captured verbatim by the steps-null DOM
// parity probe (one 2026-08 bucket with steps absent, distance_km 1.5 and
// resting_hr 54): the steps figure dashes out, the recorded non-steps
// signals still render, and the steps-unavailable note stays. Pins the
// shared summary derivation to that output — the helper extraction at
// f95a60cc dropped the secondary figures here, and this spec fails if it
// happens again.
test("Patterns keeps the non-steps figures when the latest period has no steps", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily/aggregates**", (route) =>
    route.fulfill({
      json: {
        granularity: new URL(route.request().url()).searchParams.get(
          "granularity",
        ),
        buckets: [
          {
            period: "2026-08-01T00:00:00Z",
            days: 1,
            // The period observed no ring data at all: the API reports null
            // averages and no closure share -- not fake zeros.
            move_kcal_avg: null,
            exercise_min_avg: null,
            stand_hours_avg: null,
            move_closed_pct: null,
            metrics: [
              {
                metric: "distance_km",
                value: 1.5,
                unit: "km",
                observed_days: 1,
              },
              {
                metric: "resting_hr",
                value: 54,
                unit: "bpm",
                observed_days: 1,
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/patterns?date=2026&gran=month");
  const band = page.locator(".focal-band");
  await expect(band.locator(".focal-primary-label")).toHaveText(
    "Latest period steps",
  );
  await expect(band.locator(".focal-primary-value")).toHaveText("—");
  const secondary = band.locator(".focal-secondary-item");
  await expect(secondary).toHaveCount(2);
  await expect(secondary.nth(0)).toContainText("Distance");
  await expect(secondary.nth(0)).toContainText("1.5 km");
  await expect(secondary.nth(1)).toContainText("Resting HR");
  await expect(secondary.nth(1)).toContainText("54.0 bpm");
  await expect(band.locator(".focal-empty")).toHaveText(
    "Steps unavailable for the latest period.",
  );
});

// A real 0 is an observed value: a period whose goal-bearing days closed
// none of them reports "Move closure 0%" instead of the old behavior of
// reading the 0 as missing and silently dropping the figure.
test("Patterns keeps a real zero closure figure visible", async ({ page }) => {
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily/aggregates**", (route) =>
    route.fulfill({
      json: {
        granularity: new URL(route.request().url()).searchParams.get(
          "granularity",
        ),
        buckets: [
          {
            period: "2026-08-01T00:00:00Z",
            days: 2,
            move_kcal_avg: 0,
            exercise_min_avg: 0,
            stand_hours_avg: 0,
            move_closed_pct: 0,
            metrics: [
              {
                metric: "steps",
                value: 3000,
                unit: "count",
                observed_days: 2,
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/patterns?date=2026&gran=month");
  const band = page.locator(".focal-band");
  const secondary = band.locator(".focal-secondary-item");
  await expect(secondary.nth(0)).toContainText("Move closure");
  await expect(secondary.nth(0)).toContainText("0%");
  const table = page.getByRole("table", { name: "Compare signals" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("cell", { name: "0%" })).toBeVisible();
});
