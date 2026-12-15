import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import { installPilotFixtures } from "./pilot-fixtures";
import { useDesignLanguage } from "./design-language";

// This spec pins Grapher's public markup, which is no longer the default on
// the archive: store Grapher before every load (ADR 0014).
test.beforeEach(async ({ page }) => {
  await useDesignLanguage(page, "grapher");
});

// The live archive answers one year per request (azusachino/iroha#285): the
// Run tab's records, routes and chart data differ per `?year=`. The pilot
// fixture answers every year with the same multi-year payload, which hides a
// year change that never replaces the tab's data. These parts mirror the
// server, so each selected year must visibly replace the year before it.
const instant = "2026-08-14T12:00:00Z";
const years: Record<
  string,
  { distances: number[]; city: string; origin: [number, number] }
> = {
  "2026": { distances: [10000, 2500], city: "Berlin", origin: [13.4, 52.52] },
  "2025": {
    distances: [3000, 3000, 2000],
    city: "Tokyo",
    origin: [139.7, 35.68],
  },
  "2024": { distances: [5000], city: "Paris", origin: [2.35, 48.86] },
};
// The index is newest first, as the server builds it; the archive opens there.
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
  const [lon, lat] = years[year]?.origin ?? [0, 0];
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
        city: years[year]?.city ?? "Unknown",
        location_status: "resolved",
      },
    })),
  };
}

const meta = {
  generated_at: instant,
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
  const fixture = await installPilotFixtures(page, "public");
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
  return { ...fixture, requests };
}

// The plot div, by its description: the surrounding panel section carries the
// same accessible name, so the name alone matches two regions.
function mapFor(page: Page, year: string) {
  const routes = years[year].distances.length;
  return page.getByRole("region", {
    name: `Interactive route map with ${routes} routes and ${2 * routes} recorded coordinates`,
    description:
      "Use the map zoom and pan controls to inspect route density. A route summary table follows for keyboard and screen-reader access.",
    exact: true,
  });
}

test("public cumulative distance follows the selected year on the Run tab", async ({
  page,
}) => {
  const fixture = await installPerYearArchive(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  for (const year of ["2025", "2024", "2026"]) {
    await page.getByLabel("Archive year").selectOption(year);
    const label = `Cumulative distance for ${year}`;
    await expect(
      page.getByRole("img", { name: label, exact: true }),
    ).toBeVisible();
    // Read the rendered plot through ECharts' public API: the label and the
    // HTML table can already show the new year while the plot is blank.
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
  expect(fixture.requests).toContain("/public/v1/activities?year=2025");
  expect(fixture.unknown).toEqual([]);
});

test("public route map follows the selected year on the Run tab", async ({
  page,
}) => {
  const fixture = await installPerYearArchive(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  // The reader has seen the current year's routes before changing the year.
  await mapFor(page, "2026").scrollIntoViewIfNeeded();
  await expect(mapFor(page, "2026")).toBeVisible();
  await expect(mapFor(page, "2026")).toHaveAttribute("aria-busy", "false");

  for (const year of ["2025", "2024", "2026"]) {
    await page.getByLabel("Archive year").selectOption(year);
    await expect(mapFor(page, year)).toBeVisible();
    await expect(mapFor(page, year)).toHaveAttribute("aria-busy", "false");
    await expect(
      page.getByRole("button", { name: new RegExp(years[year].city) }),
    ).toBeVisible();
    await expect(
      page.getByText("Loading routes map…", { exact: true }),
    ).toHaveCount(0);
  }
  expect(fixture.requests).toContain("/public/v1/routes?year=2025");
  expect(fixture.unknown).toEqual([]);
});
