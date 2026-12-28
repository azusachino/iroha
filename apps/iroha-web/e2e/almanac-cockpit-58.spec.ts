// Slice 58: the cockpit's Patterns page under the stored Almanac language.
// With `almanac` stored, every section the page renders (controls, rings,
// series) is the Almanac Daily composition — the paper-and-ink broadsheet
// with the `data-composition="almanac-daily"` hook, the same aggregation
// control and ruled sections with the same accessible names Grapher's page
// has, no Grapher tile class anywhere, and no horizontal overflow at 390px.
// With nothing stored the page renders Grapher's composition unchanged.
// Fixtures live in patterns-fixtures.ts.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { storeAlmanac } from "./almanac-run-fixtures";
import { installPatternsFixtures } from "./patterns-fixtures";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac Patterns page without
// rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function capture(page: Page, name: string) {
  return shotsDir
    ? page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true })
    : Promise.resolve();
}

test("almanac stored: /patterns renders the Almanac Daily composition with working aggregation", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPatternsFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/patterns");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The page renders the composition once per section: controls, rings,
  // series. No Grapher composition and no Grapher tile class anywhere.
  const composition = page.locator('[data-composition="almanac-daily"]');
  await expect(composition).toHaveCount(3);
  await expect(page.locator(".grapher-daily")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(0);
  await expect(page.locator(".stat-tile")).toHaveCount(0);

  // The aggregation control keeps Grapher's names and moves the granularity.
  const controls = page.locator('[data-composition="almanac-daily"]').first();
  await expect(controls.getByText("Aggregation")).toBeVisible();
  const month = controls.getByRole("button", { name: "month", exact: true });
  await expect(month).toBeVisible();
  await month.click();
  await expect(month).toHaveAttribute("aria-pressed", "true");
  const day = controls.getByRole("button", { name: "day", exact: true });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect(month).not.toHaveAttribute("aria-pressed", "true");
  const year = controls.getByRole("button", { name: "year", exact: true });
  await year.click();
  await expect(year).toHaveAttribute("aria-pressed", "true");

  // The period count is present next to the aggregation control.
  await expect(
    controls.getByText(/periods$|Period series unavailable/),
  ).toBeVisible();

  // The rings section: the ruled label Grapher's panel carries, with the
  // day's concentric rings drawn under it.
  const rings = page.locator('[data-composition="almanac-daily"]').nth(1);
  await expect(rings.getByText("Move, exercise, stand.")).toBeVisible();
  await expect(rings.locator("circle.arc")).toHaveCount(3);

  // The series sections: summary figures, the steps chart's ruled section,
  // and the compare-signals table with Grapher's names.
  const series = page.locator('[data-composition="almanac-daily"]').nth(2);
  await expect(series.getByText("Pattern summary")).toBeVisible();
  await expect(series.getByText("Steps over time")).toBeVisible();
  const table = series.getByRole("table", { name: "Compare signals" });
  await expect(table).toBeVisible();
  for (const header of [
    "Period",
    "Steps",
    "Distance",
    "Resting HR",
    "HRV",
    "Move",
  ]) {
    await expect(
      table.getByRole("columnheader", { name: header }),
    ).toBeVisible();
  }
});

test("almanac stored: the rings hero walks back to a ring-bearing day and states emptiness plainly", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPatternsFixtures(page);
  // A metrics-only newest day (no summary row, so no ring) must not vanish
  // the hero: the page walks back to the latest ring-bearing day.
  await page.route("**/api/v1/daily?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("cursor") === "scan-page") {
      return route.fulfill({
        json: {
          items: [
            {
              id: "synthetic-2026-09-12",
              day: "2026-09-12",
              ring: {
                move_kcal: 100,
                move_goal_kcal: 500,
                move_goal_source: "recorded",
                exercise_min: 10,
                exercise_goal_min: 30,
                exercise_goal_source: "recorded",
                stand_hours: 4,
                stand_goal_hours: 12,
                stand_goal_source: "recorded",
              },
              source: "synthetic",
            },
          ],
          has_more: false,
          next_cursor: null,
        },
      });
    }
    if (params.get("limit") === "1") {
      return route.fulfill({
        json: {
          items: [
            {
              id: "synthetic-2026-09-14",
              day: "2026-09-14",
              ring: null,
              source: "synthetic",
            },
          ],
          has_more: true,
          next_cursor: "scan-page",
        },
      });
    }
    return route.fallback();
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/patterns");

  // The same ruled rings section Grapher names, with the walked-back day's
  // three rings drawn and its date shown.
  const rings = page.locator('[data-composition="almanac-daily"]').nth(1);
  await expect(rings.getByText("Move, exercise, stand.")).toBeVisible();
  await expect(rings.getByText("2026-09-12")).toBeVisible();
  await expect(rings.locator("circle.arc")).toHaveCount(3);
});

test("almanac stored: with no ring data the hero states it instead of vanishing", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPatternsFixtures(page);
  await page.route("**/api/v1/daily?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("limit") !== "1") return route.fallback();
    return route.fulfill({
      json: {
        items: [
          {
            id: "synthetic-2026-09-14",
            day: "2026-09-14",
            ring: null,
            source: "synthetic",
          },
        ],
        has_more: false,
        next_cursor: null,
      },
    });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/patterns");

  const rings = page.locator('[data-composition="almanac-daily"]').nth(1);
  await expect(rings.getByText("Move, exercise, stand.")).toBeVisible();
  await expect(
    rings.getByText("No ring data recorded in the recent days scanned."),
  ).toBeVisible();
  await expect(rings.locator("circle.arc")).toHaveCount(0);
});

for (const [width, mode] of [
  [1280, "light"],
  [390, "dark"],
] as const) {
  test(`almanac stored ${mode} ${width}px: /patterns holds the broadsheet with no overflow`, async ({
    page,
  }) => {
    await storeAlmanac(page);
    await installPatternsFixtures(page);
    const height = 844;
    await page.setViewportSize({ width, height } satisfies ViewportSize);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });

    await page.goto("/patterns");

    const composition = page.locator('[data-composition="almanac-daily"]');
    await expect(composition).toHaveCount(3);
    await expect(page.locator(".grapher-daily")).toHaveCount(0);
    await expect(page.locator(".panel-frame")).toHaveCount(0);
    await expect(page.locator(".stat-tile")).toHaveCount(0);

    // Both scroll widths: the body's scrollWidth can exceed the document
    // element's (the html element reports 390 while the body has grown),
    // and Playwright's fullPage capture follows the wider one.
    const overflow = await page.evaluate(() => ({
      scroll: Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ),
      client: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scroll,
      "the page does not overflow inline",
    ).toBeLessThanOrEqual(overflow.client);

    await capture(page, `patterns-${width}-${mode}`);
  });
}

test("with grapher stored, /patterns renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installPatternsFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/patterns");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-daily").first()).toBeVisible();
  await expect(page.locator('[data-composition="almanac-daily"]')).toHaveCount(
    0,
  );

  // The Grapher side of the parity measure: the same full-page capture at
  // base and head must hold the same pixels.
  await capture(page, "patterns-grapher-nothing-stored");
});
