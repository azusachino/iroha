// /overview under the stored Almanac language (slice 63): with `almanac`
// stored, the cockpit dashboard renders Almanac's own Dashboard composition
// through the registry — the `data-composition="almanac-dashboard"` hook,
// the masthead nameplate as the page's single h1, the period figures as a
// ruled stat row inside the "Last N months" band, the activity calendar,
// the monthly distance chart, the sport rows, the recent movement table and
// the route footprint — with every control, link, table, state and
// accessible name Grapher's page has. The heatmap reads through the Almanac
// tokens (the shared component stays shared), no Grapher tile renders and
// nothing overflows at 390px dark. With nothing stored the Grapher
// composition renders unchanged. Fixtures come from pilot-fixtures.ts
// (overview), with sleep and media overridden so the band's secondary
// figures carry records.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { inspectPilotCharts } from "./pilot-charts";
import { measureRenderedContrast } from "./rendered-contrast";
import { contrastRatio, parseComputedColor } from "./color-contrast";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac Overview without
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

// Records for the band's sleep and library figures — the pilot fixture
// leaves both at zero, which the empty-signal test below already covers.
const sleepWithRecords = {
  session_count: 12,
  main_sleep_count: 12,
  average_asleep_s: 27000,
  average_efficiency: 0.92,
  // Two nights inside the 12-month window, two more only inside 24 months.
  main_sleep_by_month: [
    { month: "2026-08", night_count: 2, asleep_s: 54000 },
    { month: "2025-08", night_count: 2, asleep_s: 43200 },
  ],
};
const mediaWithRecords = {
  totals: {
    item_count: 57,
    completed_count: 40,
    current_completed_count: 12,
    this_year_completed: 9,
    average_rating: 4.2,
  },
  completions_by_year: [],
  completions_by_month: [
    { month: "2025-08", count: 4 },
    { month: "2026-08", count: 3 },
  ],
  score_distribution: [],
  type_split: [],
};

async function installOverviewFixtures(page: Page) {
  const fixture = await installPilotFixtures(page, "overview");
  // Later registrations win, so these overrides shadow the fixture's zeros.
  await page.route("**/api/v1/sleep/overview**", (route) =>
    route.fulfill({ json: sleepWithRecords }),
  );
  await page.route("**/api/v1/media/aggregates**", (route) =>
    route.fulfill({ json: mediaWithRecords }),
  );
  return fixture;
}

test("almanac stored: Overview renders the Almanac composition, its band figures and calendar", async ({
  page,
}) => {
  await installOverviewFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/overview");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The composition is Almanac's own hook, and no Grapher tile renders.
  const composition = page.locator('[data-composition="almanac-dashboard"]');
  await expect(composition).toBeVisible();
  await expect(page.locator(".grapher-dashboard")).toHaveCount(0);
  await expect(page.locator(".focal-band")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(0);

  // Exactly one h1 — the masthead nameplate.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Overview");

  // The action link Grapher's route header carries keeps its name.
  await expect(
    composition.getByRole("link", { name: "Open movement archive" }),
  ).toHaveAttribute("href", "/motion");

  // The period band keeps Grapher's region name and control names; the
  // figures read off the same shared view model: the primary period
  // distance, the movement reading, then sleep and library.
  const band = page.getByRole("region", { name: "Last 12 months" });
  await expect(band).toBeVisible();
  await expect(
    band.getByRole("group", { name: "Distance chart range", exact: true }),
  ).toBeVisible();
  await expect(
    band.getByRole("button", { name: "12M: Last 12 months", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(band.getByText("12.50 km")).toBeVisible();
  await expect(band.getByText("1 activity")).toBeVisible();
  await expect(band.getByText("1 day", { exact: true })).toBeVisible();
  await expect(band.getByText("Active days")).toBeVisible();
  await expect(band.getByText("7 h 30 min")).toBeVisible();
  await expect(band.getByText("Average per night")).toBeVisible();
  await expect(band.getByText("3", { exact: true })).toBeVisible();
  await expect(band.getByText("Finished · 57 items in total")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "run: 1 activity records", exact: true }),
  ).toBeVisible();

  // The explore links of the band's secondary items keep their names and
  // destinations.
  await expect(
    band.getByRole("link", { name: "Explore movement →" }),
  ).toHaveAttribute("href", "/motion");
  await expect(
    band.getByRole("link", { name: "Explore sleep →" }),
  ).toHaveAttribute("href", "/night");
  await expect(
    band.getByRole("link", { name: "Explore library →" }),
  ).toHaveAttribute("href", "/library");

  // The one empty signal in the populated fixture: no recorded routes.
  await expect(band.getByText("No routes recorded yet")).toBeVisible();

  // The activity calendar: the same name and count line, on Almanac tokens.
  // The ruled section and the shared heatmap section share the name (as
  // Grapher's panel and embedded calendar do), so take the outer one.
  const calendar = page
    .getByRole("region", { name: "Activity calendar", exact: true })
    .first();
  await expect(calendar).toBeVisible();
  await expect(
    composition.getByText("1 active day", { exact: true }),
  ).toBeVisible();
  // Light paper: the empty cell is the ink-washed rule tone (not the
  // host's bluish surface-2 it faintly rendered with before), a populated
  // cell mixes the vermilion accent over that base — and both levels hold
  // 3:1 non-text contrast against the paper (the fix round's finding: the
  // soft rule alone measured 1.34:1 here).
  const paper = await composition.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  for (const [level, expected] of [
    [0, "color(srgb 0.527059 0.497255 0.435294)"],
    [1, "color(srgb 0.589647 0.390471 0.32549)"],
  ] as const) {
    const cell = calendar
      .locator(`.heatmap-grid .cell[data-level="${level}"]:not(.empty)`)
      .first();
    await expect(cell).toBeVisible();
    // Chromium serializes the srgb mix through color-mix's resolution.
    const paint = await cell.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(paint, `level ${level} cell paint`).toBe(expected);
    expect(
      contrastRatio(parseComputedColor(paint), parseComputedColor(paper)),
      `level ${level} cell vs light paper`,
    ).toBeGreaterThanOrEqual(3);
  }

  // The monthly distance window: the fixture's second month sits outside
  // the 12-month window, so the single-month note shows — then 24M widens
  // the window and the shared chart draws both months.
  const monthly = page.getByRole("region", { name: "Monthly distance" });
  await expect(monthly).toBeVisible();
  await expect(
    monthly.getByText(/Single active month: August 2026 with 12\.50 km\./),
  ).toBeVisible();
  await band
    .getByRole("button", { name: "24M: Last 24 months", exact: true })
    .click();
  const band24 = page.getByRole("region", { name: "Last 24 months" });
  await expect(band24).toBeVisible();
  await expect(
    band24.getByRole("button", { name: "24M: Last 24 months", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // Both fixture months now sit in the window, so the band's period
  // distance reads the sum of the two.
  await expect(band24.getByText("20.50 km")).toBeVisible();
  // So does every other figure: active days, the night average, the titles
  // finished and the sport counts all read the wider window.
  await expect(band24.getByText("2 days", { exact: true })).toBeVisible();
  await expect(band24.getByText("6 h 45 min")).toBeVisible();
  await expect(band24.getByText("7", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "run: 2 activity records", exact: true }),
  ).toBeVisible();
  const charts = await page.evaluate(inspectPilotCharts);
  expect(charts.verified).toBe(true);
  const distance = charts.charts.find((chart) =>
    chart.series.some((series) => series.name === "Distance"),
  );
  expect(distance).toBeTruthy();
  const series = distance!.series.find((item) => item.name === "Distance")!;
  // The chart's series data carries {value, itemStyle} entries.
  const points = series.data!.map((entry) =>
    Number((entry as { value: unknown }).value),
  );
  expect(points.length).toBe(24);
  expect(points).toContain(12.5);
  expect(points).toContain(8);
  // The comparison line names the previous window month and the difference.
  await expect(monthly.getByText(/vs \w+ 2026/)).toBeVisible();

  await capture(page, "overview-almanac-1280-light");
});

test("almanac stored: sport rows and recent movement navigate with Grapher's names", async ({
  page,
}) => {
  await installOverviewFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/overview");

  const composition = page.locator('[data-composition="almanac-dashboard"]');
  await expect(composition).toBeVisible();

  // The panel links around the two sections keep their names.
  await expect(
    composition.getByRole("link", { name: "All records" }),
  ).toBeVisible();
  await expect(
    composition.getByRole("link", { name: "Browse archive" }),
  ).toBeVisible();

  // The sport list: the same accessible name per row, and the click lands
  // on Motion filtered by the sport.
  const sportRow = page.getByRole("button", {
    name: "run: 1 activity records",
    exact: true,
  });
  await expect(sportRow).toBeVisible();
  await sportRow.click();
  // Motion appends its own date scope beside the sport filter.
  await expect(page).toHaveURL(/\/motion\?sport=run/);

  // Back on the dashboard, the recent movement table keeps its columns and
  // its row links land on the record pages.
  await page.goBack();
  await expect(composition).toBeVisible();
  const movement = page.getByRole("table", { name: "Recent movement" });
  await expect(movement).toBeVisible();
  for (const column of ["Date", "Activity", "Distance", "Duration"]) {
    await expect(
      movement.getByRole("columnheader", { name: column }),
    ).toBeVisible();
  }
  await movement.getByRole("button", { name: "Synthetic run 2026" }).click();
  await expect(page).toHaveURL(/\/motion\/synthetic-2026$/);
});

test("almanac stored: a failing overview read keeps the retry wording and recovers", async ({
  page,
}) => {
  await installOverviewFixtures(page);
  await page.route("**/api/v1/activities/overview**", (route) =>
    route.fulfill({ status: 503, json: { error: "synthetic failure" } }),
  );
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/overview");

  const composition = page.locator('[data-composition="almanac-dashboard"]');
  await expect(composition).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry overview" });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(retry).toBeVisible();

  // The failing read recovers into the figures once the route heals.
  await page.unroute("**/api/v1/activities/overview**");
  await retry.click();
  await expect(
    page
      .getByRole("region", { name: "Overview figures" })
      .getByText("12.50 km"),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("almanac stored, empty records: every section states its empty signal", async ({
  page,
}) => {
  await installPilotFixtures(page, "overview", "empty");
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/overview");

  const composition = page.locator('[data-composition="almanac-dashboard"]');
  await expect(composition).toBeVisible();

  // The band folds to the primary figure alone (the fixture's unknown
  // distance reads "0 m" at this size) and joins the empty notes exactly
  // as Grapher's focal band states them.
  const band = page.getByRole("region", { name: "Last 12 months" });
  await expect(band).toBeVisible();
  await expect(band.getByText("0 m", { exact: true })).toBeVisible();
  await expect(
    band.getByText(
      "Movement has no records · Sleep has no records · Library has no records · No routes recorded yet",
    ),
  ).toBeVisible();

  // The monthly distance window holds no recorded distance.
  await expect(
    page.getByText("No recorded distance in this window.", { exact: true }),
  ).toBeVisible();

  // The sport list and the recent movement table each state their empty
  // note with Grapher's wording.
  await expect(
    page.getByText("No activity categories to compare yet.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No movement records to show yet.", { exact: true }),
  ).toBeVisible();
});

test("almanac stored 390px dark: nothing overflows and the composition reads Almanac tones", async ({
  page,
}) => {
  await installOverviewFixtures(page);
  await storeAlmanac(page);
  const width = 390;
  await page.setViewportSize({ width, height: 844 } satisfies ViewportSize);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/overview");

  const composition = page.locator('[data-composition="almanac-dashboard"]');
  await expect(composition).toBeVisible();
  await expect(page.locator(".grapher-dashboard")).toHaveCount(0);

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // Dark charcoal paper: the empty cell is the ink-washed rule tone, and
  // levels 0 and 1 hold 3:1 against the charcoal (the fix round's finding:
  // the soft rule alone measured 1.50:1 here).
  const calendar = page
    .getByRole("region", { name: "Activity calendar", exact: true })
    .first();
  await expect(calendar).toBeVisible();
  const paperDark = await composition.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  for (const [level, expected] of [
    [0, "color(srgb 0.515686 0.485098 0.417255)"],
    [1, "color(srgb 0.653627 0.455314 0.379647)"],
  ] as const) {
    const cell = calendar
      .locator(`.heatmap-grid .cell[data-level="${level}"]:not(.empty)`)
      .first();
    await expect(cell).toBeVisible();
    const paint = await cell.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(paint, `level ${level} cell paint`).toBe(expected);
    expect(
      contrastRatio(parseComputedColor(paint), parseComputedColor(paperDark)),
      `level ${level} cell vs dark paper`,
    ).toBeGreaterThanOrEqual(3);
  }

  // Grapher's generic tokens resolve to Almanac tones inside the
  // composition (the fix round's findings): the shared heatmap's scroll
  // hint reads ink-muted, not the host's slate rgb(148, 163, 184).
  const scrollHint = composition.locator(".scroll-hint");
  await expect(scrollHint).toBeVisible();
  expect(await scrollHint.evaluate((el) => getComputedStyle(el).color)).toBe(
    "rgb(163, 154, 134)",
  );

  // The recent-movement table's header rule is the soft hairline, not the
  // host's navy rgb(36, 48, 71).
  const movement = page.getByRole("table", { name: "Recent movement" });
  await expect(movement).toBeVisible();
  expect(
    await movement
      .getByRole("columnheader", { name: "Date" })
      .evaluate((el) => getComputedStyle(el).borderBottomColor),
  ).toBe("rgb(58, 53, 42)");

  // The shared chart draws with Almanac tones too: widen to 24M so the
  // monthly chart renders, then read the axis-label colour the chart
  // rendered with — ink-muted, not the host slate rgb(148, 163, 184).
  await page
    .getByRole("region", { name: "Last 12 months" })
    .getByRole("button", { name: "24M: Last 24 months", exact: true })
    .click();
  const chartsDark = await page.evaluate(inspectPilotCharts);
  const distanceDark = chartsDark.charts.find((chart) =>
    chart.series.some((series) => series.name === "Distance"),
  );
  expect(distanceDark).toBeTruthy();
  expect(distanceDark!.xAxis[0]?.axisLabelColor).toBe("#a39a86");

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

  await capture(page, "overview-almanac-390-dark");
});

test("with grapher stored, Overview renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installOverviewFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/overview");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-dashboard")).toBeVisible();
  await expect(
    page.locator('[data-composition="almanac-dashboard"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  const band = page.getByRole("region", { name: "Last 12 months" });
  await expect(band.locator(".focal-primary-value")).toHaveText("12.50 km");
});
