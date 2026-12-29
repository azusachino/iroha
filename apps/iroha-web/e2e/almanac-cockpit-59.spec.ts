// /motion under the stored Almanac language (slice 59): with `almanac`
// stored, the route renders Almanac's own Activities composition through the
// registry — the `data-composition="almanac-activities"` hook, the masthead
// nameplate as the page's single h1, the ruled summary figures, the movement
// section and the ruled records table — with every control, table, state and
// accessible name Grapher's page has: the year/month/sport filters, the
// refresh, the exact movement series table, paging, and the retry notices of
// every failing read. No Grapher tile renders under Almanac and nothing
// overflows at 390px dark. With nothing stored the Grapher composition
// renders unchanged. The Almanac cases fail when the route hard-codes
// Grapher's composition. Fixtures come from motion-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installMotionFixtures } from "./motion-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac Motion page without
// rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

function capture(page: Page, name: string) {
  return shotsDir
    ? (mkdirSync(shotsDir, { recursive: true }),
      page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true }))
    : Promise.resolve();
}

test("almanac stored: Motion renders the Almanac composition, its figures, filters and records table", async ({
  page,
}) => {
  const fixture = await installMotionFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/motion");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The composition is Almanac's own hook, and no Grapher tile renders.
  const composition = page.locator('[data-composition="almanac-activities"]');
  await expect(composition).toBeVisible();
  await expect(page.locator(".grapher-activities")).toHaveCount(0);
  await expect(page.locator(".focal-band")).toHaveCount(0);

  // Exactly one h1 — the masthead nameplate.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Motion");

  // The summary region carries its figures; the default scope is the
  // current year, so the fixture's two 2026 records shape the row.
  const summary = page.getByRole("region", {
    name: "Motion summary",
    exact: true,
  });
  await expect(summary).toBeVisible();
  await expect(summary.getByText("20.50 km")).toBeVisible();
  const sessionFigure = summary.locator(".stat", { hasText: "Sessions" });
  await expect(sessionFigure.getByText("2", { exact: true })).toBeVisible();
  await expect(summary.getByText("2:04:00")).toBeVisible();
  const sportFigure = summary.locator(".stat", { hasText: "Sports" });
  await expect(sportFigure.getByText("1", { exact: true })).toBeVisible();

  // The period filters keep Grapher's accessible names and work. Lifetime
  // widens the figures to every fixture record; the month level honestly
  // needs a year, so it is disabled under Lifetime.
  const year = page.getByRole("combobox", { name: "Filter by year" });
  await expect(year).toBeVisible();
  await year.selectOption({ label: "Lifetime" });
  await expect(summary.getByText("41.00 km")).toBeVisible();
  await expect(
    summary.locator(".stat", { hasText: "Sessions" }).getByText("4", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(summary.getByText("4:08:00")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Filter by month" }),
  ).toBeDisabled();

  // Back on the year, the month narrows the records to its month.
  await year.selectOption({ label: "2026" });
  const month = page.getByRole("combobox", { name: "Filter by month" });
  await expect(month).toBeEnabled();
  await month.selectOption({ label: "2026-09" });
  const records = page.getByRole("region", {
    name: "Activity records",
    exact: true,
  });
  await expect(records).toBeVisible();
  await expect(
    records.getByRole("link", { name: "Synthetic run 2026-09", exact: true }),
  ).toBeVisible();
  await expect(
    records.getByRole("link", { name: "Synthetic run 2026-08", exact: true }),
  ).toHaveCount(0);

  // All months again, then the sport filter: it keeps its name and option
  // labels, and choosing the sport keeps the rows and marks the URL.
  await month.selectOption({ label: "All months" });
  const sport = page.getByRole("combobox", { name: "Sport", exact: true });
  await expect(sport).toBeVisible();
  await expect(sport.locator("option", { hasText: "All sports" })).toHaveCount(
    1,
  );
  await sport.selectOption({ label: "Run" });
  await expect(
    records.getByRole("link", { name: "Synthetic run 2026-09", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/sport=run/);

  // The movement section states its coverage and shows the exact series
  // table for the year (the fixture's two observed months).
  await expect(composition.getByText("2 / 12 periods observed")).toBeVisible();
  const seriesTable = page.getByRole("table", {
    name: "Exact movement series",
  });
  await expect(seriesTable).toBeVisible();
  await expect(seriesTable).toContainText("2026-09");
  await expect(seriesTable).toContainText("8.00 km");
  await expect(seriesTable).toContainText("2026-08");
  await expect(seriesTable).toContainText("12.50 km");

  // The records table keeps its name and columns.
  const recordsTable = page.getByRole("table", {
    name: "Motion exact activity records",
  });
  await expect(recordsTable).toBeVisible();
  // Each rendered row contributes two links: its row (role="link") and
  // its title anchor.
  await expect(
    recordsTable.getByRole("link", {
      name: "Synthetic run 2026-08",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    recordsTable.getByRole("link", {
      name: "Synthetic run 2026-09",
      exact: true,
    }),
  ).toBeVisible();
  for (const column of ["Date", "Activity", "Distance", "Duration", "Pace"]) {
    await expect(
      recordsTable.getByRole("columnheader", { name: column }),
    ).toBeVisible();
  }

  // Hover tints the whole row: no cell, title included, paints its own.
  const row = recordsTable.locator(".activity-row").first();
  const paper = await row.evaluate((el) => getComputedStyle(el).background);
  await row.hover();
  await expect
    .poll(() => row.evaluate((el) => getComputedStyle(el).background))
    .not.toBe(paper);
  const cellPaints = await row
    .locator("th, td")
    .evaluateAll((cells) =>
      cells.map((cell) => getComputedStyle(cell).backgroundColor),
    );
  expect(new Set(cellPaints)).toEqual(new Set(["rgba(0, 0, 0, 0)"]));
  await page.mouse.move(0, 0);

  expect(fixture.unknown).toEqual([]);
  await capture(page, "motion-almanac-1280-light");
});

test("almanac stored: the refresh and the load-more path work in the Almanac records table", async ({
  page,
}) => {
  const fixture = await installMotionFixtures(page);
  fixture.paginated = true;
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  // The production sentinel can page before a manual click; hold the
  // cursor request so the button path is the one under test.
  let release!: () => void;
  fixture.pageHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await page.goto("/motion");

    const composition = page.locator('[data-composition="almanac-activities"]');
    await expect(composition).toBeVisible();
    const records = page.getByRole("region", {
      name: "Activity records",
      exact: true,
    });
    await expect(
      records.getByRole("link", { name: "Synthetic run 2026-08", exact: true }),
    ).toBeVisible();

    // The refresh button keeps its name and reloads the scope.
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(
      records.getByRole("link", { name: "Synthetic run 2026-08", exact: true }),
    ).toBeVisible();

    // Paging: the year's first row is on the page, the rest behind the
    // cursor; "Load more rows" appends them. Each rendered row contributes
    // two links: its row (role="link") and its title anchor.
    const recordsTable = page.getByRole("table", {
      name: "Motion exact activity records",
    });
    await expect(recordsTable.getByRole("link")).toHaveCount(2);
    // The page's own sentinel may already be walking the held cursor
    // (the button then reads its loading state); otherwise the idle
    // button is clickable and the manual click drives the same request.
    const idle = page.getByRole("button", { name: "Load more rows" });
    const busy = page.getByRole("button", { name: "Loading…" });
    await expect(idle.or(busy)).toBeVisible();
    if (await idle.isVisible().catch(() => false)) await idle.click();
    release();
    await expect(recordsTable.getByRole("link")).toHaveCount(8);
    await expect(
      records.getByRole("link", {
        name: "Synthetic next run 2026-09",
        exact: true,
      }),
    ).toBeVisible();

    expect(fixture.unknown).toEqual([]);
  } finally {
    release();
    fixture.pageHold = null;
  }
});

test("almanac stored: every failing read keeps Grapher's retry wording and recovers", async ({
  page,
}) => {
  const fixture = await installMotionFixtures(page);
  fixture.failures.add("bounds");
  fixture.failures.add("summary");
  fixture.failures.add("records");
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/motion");

  const composition = page.locator('[data-composition="almanac-activities"]');
  await expect(composition).toBeVisible();

  // The three failing reads surface their notices with Grapher's labels.
  await expect(
    page.getByRole("button", { name: "Retry activity date range" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry activity summary" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry activities" }),
  ).toBeVisible();

  // The movement series only asks once a scope window exists; with the
  // year scope restored it fails with its own retry name, then recovers
  // into the exact series table.
  fixture.failures.clear();
  fixture.failures.add("series");
  await page.getByRole("button", { name: "Retry activity date range" }).click();
  const year = page.getByRole("combobox", { name: "Filter by year" });
  await expect(year).toBeEnabled();
  // A year CHANGE re-runs the series read; re-selecting the current one
  // would fire no event at all.
  await year.selectOption({ label: "2025" });
  await expect(
    page.getByRole("button", { name: "Retry movement series" }),
  ).toBeVisible();

  fixture.failures.clear();
  await page.getByRole("button", { name: "Retry movement series" }).click();
  await expect(
    page.getByRole("table", { name: "Exact movement series" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(fixture.unknown).toEqual([]);
});

test("almanac stored 390px dark: the ruled tables scroll inside their regions, nothing overflows", async ({
  page,
}) => {
  const fixture = await installMotionFixtures(page);
  await storeAlmanac(page);
  const width = 390;
  await page.setViewportSize({ width, height: 844 } satisfies ViewportSize);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/motion");

  const composition = page.locator('[data-composition="almanac-activities"]');
  await expect(composition).toBeVisible();
  await expect(page.locator(".grapher-activities")).toHaveCount(0);

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // Each exact table scrolls in its own region; the regions stay inside
  // the viewport instead of pushing the page wider.
  for (const label of [
    "Exact movement series scroll area",
    "Motion exact activity records",
  ]) {
    const region = page.getByRole("region", { name: label });
    await expect(region).toBeVisible();
    const box = (await region.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }

  // The mode's own paint holds contrast on the paper.
  await expect
    .poll(
      async () =>
        (await page.evaluate(measureRenderedContrast, true)).textPairs.length,
    )
    .toBeGreaterThan(0);
  const measured = await page.evaluate(measureRenderedContrast, true);
  for (const pair of measured.textPairs) {
    expect(pair.ratio, pair.text).not.toBeNull();
    expect(pair.ratio!, pair.text).toBeGreaterThanOrEqual(pair.required);
  }

  expect(fixture.unknown).toEqual([]);
  await capture(page, "motion-almanac-390-dark");
});

test("almanac stored: retrying the date range from the keyboard returns focus to the period filter", async ({
  page,
}) => {
  const fixture = await installMotionFixtures(page);
  fixture.failures.add("bounds");
  await storeAlmanac(page);
  await page.goto("/motion?date=2026-08");

  const retry = page.getByRole("button", {
    name: "Retry activity date range",
    exact: true,
  });
  await expect(retry).toBeVisible();
  fixture.failures.clear();
  await retry.press("Enter");

  await expect(retry).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Filter by year" }),
  ).toBeFocused();
  expect(fixture.unknown).toEqual([]);
});

test("with grapher stored, Motion renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  const fixture = await installMotionFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/motion");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-activities")).toBeVisible();
  await expect(
    page.locator('[data-composition="almanac-activities"]'),
  ).toHaveCount(0);
  const header = page.getByRole("region", {
    name: "Motion header",
    exact: true,
  });
  await expect(header).toBeVisible();
  await expect(header.getByRole("heading", { name: "Motion" })).toBeVisible();
  expect(fixture.unknown).toEqual([]);
});
