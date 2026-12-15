// The public showcase's frame under the stored Almanac language: the masthead
// carries the page's one h1 and the site name reads once, the year row is a
// row of year buttons whose switch redraws the Run tab's chart, the section
// tabs switch by click and by arrow keys on the same id wiring the panels
// resolve, nothing overflows the page at 390px, and the frame holds rendered
// contrast in light and dark. Under the stored Grapher choice the frame stays
// RouteHeader's; public-year-switch.spec.ts keeps covering its year select.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import { installPilotFixtures } from "./pilot-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";
import { useDesignLanguage } from "./design-language";

const SITE_NAME = "Miles & Margins";

// When E2E_SHOTS_DIR is set, the two capture tests write the top of the page
// there, so a review can see the Almanac frame without rerunning the suite.
const shotsDir = process.env.E2E_SHOTS_DIR;

function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

// The per-year archive below mirrors public-year-switch.spec.ts's fixture
// (the pilot fixture answers every year with one multi-year payload, which
// would hide a year switch that never replaces the tab's data); it swaps the
// Grapher year select for the Almanac year row's buttons.
const years: Record<string, { distances: number[]; city: string }> = {
  "2026": { distances: [10000, 2500], city: "Berlin" },
  "2025": { distances: [3000, 3000, 2000], city: "Tokyo" },
  "2024": { distances: [5000], city: "Paris" },
};
const newestFirst = Object.keys(years).sort((a, b) => Number(b) - Number(a));

function activitiesFor(year: string) {
  return (years[year]?.distances ?? []).map((distance, index) => ({
    id: `switch-${year}-${index}`,
    sport_type: "run",
    title: `Synthetic run ${year} #${index + 1}`,
    started_at: `${year}-08-14T12:00:00Z`,
    timezone: "UTC",
    distance_m: distance,
    duration_s: 600 * (index + 1),
  }));
}

function summaryFor(year: string) {
  const rows = activitiesFor(year);
  const totals = {
    activity_count: rows.length,
    distance_m: rows.reduce((sum, row) => sum + row.distance_m, 0),
    distance_known_count: rows.length,
    distance_unknown_count: 0,
    duration_s: rows.reduce((sum, row) => sum + row.duration_s, 0),
    elevation_gain_m: 0,
  };
  return {
    totals,
    by_year: [{ ...totals, key: year }],
    by_month: [{ ...totals, key: `${year}-08` }],
    by_sport: [{ ...totals, key: "run" }],
  };
}

function routesFor(year: string) {
  const cities = years[year]?.city;
  const origin: Record<string, [number, number]> = {
    Berlin: [13.4, 52.52],
    Tokyo: [139.7, 35.68],
    Paris: [2.35, 48.86],
  };
  const [lon, lat] = origin[cities ?? ""] ?? [0, 0];
  return {
    type: "FeatureCollection",
    features: (years[year]?.distances ?? []).map((_, index) => ({
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [
          [lon, lat],
          [lon + 0.01, lat + 0.01],
        ],
      },
      properties: {
        activity_id: `switch-${year}-${index}`,
        sport_type: "run",
        year,
        city: cities ?? "Unknown",
        location_status: "resolved",
      },
    })),
  };
}

const meta = {
  generated_at: "2026-08-14T12:00:00Z",
  activity_count: newestFirst.length,
  years: newestFirst.map((year) => ({
    year: Number(year),
    activities: years[year].distances.length,
    books: 0,
    anime: 0,
    games: 0,
    manga: 0,
  })),
  undated: { books: 0, anime: 0, games: 0, manga: 0 },
};

async function installPerYearArchive(page: Page) {
  await installPilotFixtures(page, "public");
  const requests: string[] = [];
  await page.route("**/public/v1/**", (route) => {
    const url = new URL(route.request().url());
    const year = url.searchParams.get("year") ?? "";
    const part = url.pathname.split("/").pop()!;
    requests.push(`${url.pathname}?year=${year}`);
    const parts: Record<string, unknown> = {
      summary: summaryFor(year),
      activities: activitiesFor(year),
      meta,
      routes: routesFor(year),
      books: [],
      anime: [],
      games: [],
      manga: [],
    };
    if (!(part in parts)) return route.fallback();
    return route.fulfill({ json: parts[part] });
  });
  await page.route("**/tile.openstreetmap.org/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  return { requests };
}

test("almanac stored: the masthead carries the page's one h1 and the site name once", async ({
  page,
}) => {
  await storeAlmanac(page);
  const fixture = await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(SITE_NAME);
  // The footer repeats the name inside a longer line, so only the masthead
  // matches an exact-text match; the old brand-title h1 would be a second.
  await expect(page.getByText(SITE_NAME, { exact: true })).toHaveCount(1);

  expect(fixture.unknown).toEqual([]);
});

test("almanac stored: the scope line follows the year and the tab", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPerYearArchive(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  // Run: the same scope line Grapher's RouteHeader shows, derived from the
  // selected year and sport filter.
  await expect(
    page.getByText("Observed year: 2026 · All sports", { exact: true }),
  ).toBeVisible();

  const yearRow = page.getByRole("group", { name: "Archive year" });
  await yearRow.getByRole("button", { name: "2025" }).click();
  await expect(
    page.getByText("Observed year: 2025 · All sports", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Observed year: 2026 · All sports", { exact: true }),
  ).toHaveCount(0);

  // A tab switch swaps the run scope for the section's own context, and a
  // switch back brings the run scope's now-selected year with it.
  const tablist = page.getByRole("tablist", { name: "Archive sections" });
  await tablist.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByText("A record of books and reading", { exact: true }),
  ).toBeVisible();
  await tablist.getByRole("tab", { name: "Run" }).click();
  await expect(
    page.getByText("Observed year: 2025 · All sports", { exact: true }),
  ).toBeVisible();
});

test("almanac stored: one h1 and one site name in the loaded archive, the load error and the selected activity", async ({
  page,
}) => {
  await storeAlmanac(page);

  // The loaded archive: the masthead owns the page's one h1.
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(SITE_NAME);
  await expect(page.getByText(SITE_NAME, { exact: true })).toHaveCount(1);

  // The load-error state: the data read fails, and the archive's own
  // heading stays at h2 beside the masthead's one h1.
  await page.unrouteAll({ behavior: "wait" });
  await installPilotFixtures(page, "public", "error");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(SITE_NAME);
  await expect(page.getByText(SITE_NAME, { exact: true })).toHaveCount(1);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Public activity data unavailable",
    }),
  ).toBeVisible();

  // The selected-activity view, from the same fixtures: the hero heading is
  // an h2 and the site name reads once, from the masthead.
  await page.unrouteAll({ behavior: "wait" });
  await installPilotFixtures(page, "public");
  await page.goto(`${PUBLIC_BASE_URL}/?activity=synthetic-2026`);
  await expect(
    page.getByRole("heading", { level: 2, name: "The shape of the miles." }),
  ).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(SITE_NAME);
  await expect(page.getByText(SITE_NAME, { exact: true })).toHaveCount(1);
});

test("with grapher stored, Grapher's three public states keep their heading levels", async ({
  page,
}) => {
  // Grapher is no longer the archive default; opt in (ADR 0014).
  await useDesignLanguage(page, "grapher");
  // The loaded archive: RouteHeader's brand title is the one h1.
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(SITE_NAME);

  // The load-error state: the archive's own heading stays an h1.
  await page.unrouteAll({ behavior: "wait" });
  await installPilotFixtures(page, "public", "error");
  await page.goto(PUBLIC_BASE_URL);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Public activity data unavailable",
    }),
  ).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);

  // The selected-activity view: the hero heading stays an h1.
  await page.unrouteAll({ behavior: "wait" });
  await installPilotFixtures(page, "public");
  await page.goto(`${PUBLIC_BASE_URL}/?activity=synthetic-2026`);
  await expect(
    page.getByRole("heading", { level: 1, name: "The shape of the miles." }),
  ).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
});

test("almanac stored: the year row redraws the Run tab's cumulative chart", async ({
  page,
}) => {
  await storeAlmanac(page);
  const { requests } = await installPerYearArchive(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  const yearRow = page.getByRole("group", { name: "Archive year" });
  await expect(yearRow).toBeVisible();
  for (const year of ["2025", "2024", "2026"]) {
    await yearRow.getByRole("button", { name: year }).click();
    await expect(yearRow.getByRole("button", { name: year })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const label = `Cumulative distance for ${year}`;
    await expect(
      page.getByRole("img", { name: label, exact: true }),
    ).toBeVisible();
    // Read the rendered plot through ECharts' public API, as
    // public-year-switch.spec.ts does: the label alone can already show the
    // new year while the plot is blank.
    await expect
      .poll(async () => {
        const option = await page.evaluate(inspectPilotCharts);
        return option.verified
          ? option.charts
              .find((chart) => chart.label === label)
              ?.series.map((series) => ({
                year: series.name,
                august: series.data?.[7],
              }))
          : [];
      })
      .toEqual([
        { year, august: years[year].distances.reduce((a, b) => a + b, 0) },
      ]);
  }
  expect(requests).toContain("/public/v1/activities?year=2025");
});

test("almanac stored: the section tabs switch by click and by arrow keys", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  const tablist = page.getByRole("tablist", { name: "Archive sections" });
  await expect(tablist.getByRole("tab", { name: "Run" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await tablist.getByRole("tab", { name: "Books" }).click();
  await expect(page.getByRole("tabpanel", { name: "Books" })).toBeVisible();

  // Back to the first tab, then walk with the keyboard: the tabs keep the
  // archive's arrow-key machinery and roving tabindex under Almanac.
  await tablist.getByRole("tab", { name: "Run" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tabpanel", { name: "Books" })).toBeVisible();
  await expect(tablist.getByRole("tab", { name: "Books" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  await expect(tablist.getByRole("tab", { name: "Run" })).toBeFocused();
});

for (const [width, mode] of [
  [1280, "light"],
  [390, "dark"],
] as const) {
  test(`almanac stored ${mode} ${width}px: frame renders, no overflow, rendered contrast`, async ({
    page,
  }) => {
    const height = 800;
    await page.setViewportSize({ width, height } satisfies ViewportSize);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await storeAlmanac(page);
    await installPilotFixtures(page, "public");

    await page.goto(PUBLIC_BASE_URL);
    await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Archive year" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tablist", { name: "Archive sections" }),
    ).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scroll,
      "the page does not overflow inline",
    ).toBeLessThanOrEqual(overflow.client);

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

    if (shotsDir)
      await page.screenshot({
        path: `${shotsDir}/almanac-frame-${width}-${mode}.png`,
      });
  });
}
