import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import { installReportsFixtures } from "./reports-fixtures";
import { installNightFixtures } from "./night-fixtures";
import { installLibraryFixtures } from "./library-fixtures";
import { fakeSession } from "./session";
import { inspectPilotCharts } from "./pilot-charts";
import { useDesignLanguage } from "./design-language";
import type { Route } from "@playwright/test";

// First-paint series guard: every ECharts chart mounted on a real page must
// carry real series data through the public API on first render and again
// after its page's scope switch — not just a canvas on screen. The guard
// observes painted series, not effect scheduling: a one-shot repaint race is
// not observable from a page-level test (a later effect repaints before the
// test can look), so the year-chart race stays covered by
// public-year-switch.spec.ts.

type ChartSnapshot = Awaited<ReturnType<typeof inspectPilotCharts>>;

// ECharts data points arrive either raw numbers or BarChart's option items
// ({ value, itemStyle, ... }), so unwrap to the plotted value before calling
// a point observed.
function observedValue(point: unknown): unknown {
  return point != null && typeof point === "object" && "value" in point
    ? (point as { value: unknown }).value
    : point;
}

function hasObservedData(series: { data?: unknown[] }): boolean {
  return (
    series.data?.some((point) => {
      const value = observedValue(point);
      return value !== null && value !== undefined;
    }) ?? false
  );
}

async function expectChartsPainted(
  page: Page,
  minimum: number,
  options: { allowEmptySeriesLabels?: (string | RegExp)[] } = {},
) {
  const snapshot: ChartSnapshot = await page.evaluate(inspectPilotCharts);
  expect(snapshot.verified).toBe(true);
  if (!snapshot.verified) return snapshot;
  expect(snapshot.charts.length, "rendered charts").toBeGreaterThanOrEqual(
    minimum,
  );
  const painted: string[] = [];
  for (const chart of snapshot.charts) {
    expect(
      chart.series.length,
      `${chart.label ?? "chart"} series`,
    ).toBeGreaterThan(0);
    for (const series of chart.series) {
      if (hasObservedData(series)) painted.push(`${chart.label ?? "chart"}`);
      // An all-null series is honest when its source observed nothing for the
      // whole window; a scheduling bug instead consumes a change that HAD
      // data. The exemption is scoped to charts named here by their
      // accessible name, never page-wide.
      else
        expect(
          options.allowEmptySeriesLabels?.some((pattern) =>
            typeof pattern === "string"
              ? pattern === (chart.label ?? "")
              : pattern.test(chart.label ?? ""),
          ),
          `${chart.label ?? "chart"} series empty without a named exemption`,
        ).toBe(true);
    }
  }
  expect(painted.length, "series with observed data").toBeGreaterThan(0);
  return snapshot;
}

// The Reports page renders two charts whose accessible name starts with
// "Distance chart" — the movement trend (ReportComparison.svelte) and the
// observed month's distance by sport (grapher/Reports.svelte). Neither is a
// legitimately empty card in the fixture, so both must carry non-null series
// data; a regression leaving either all-null must fail here.
function expectPaintedDistanceCharts(snapshot: ChartSnapshot) {
  const distanceCharts = snapshot.charts.filter((chart) =>
    /^Distance chart/.test(chart.label ?? ""),
  );
  expect(
    distanceCharts.length,
    "movement trend and distance by sport charts",
  ).toBe(2);
  for (const chart of distanceCharts) {
    expect(
      chart.series.some(hasObservedData),
      `${chart.label} carries non-null series data`,
    ).toBe(true);
  }
}

test("run tab charts paint at first render and again after a year switch", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  // Grapher's startup is no longer the archive default; opt in (ADR 0014).
  await useDesignLanguage(page, "grapher");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Cumulative distance for 2026" }),
  ).toBeVisible();
  let snapshot = await expectChartsPainted(page, 2);
  expect(
    snapshot.verified &&
      snapshot.charts.some(
        (chart) => chart.label === "Monthly distance for 2026",
      ),
  ).toBe(true);

  await page.getByLabel("Archive year").selectOption("2025");
  await expect(
    page.getByRole("img", { name: "Monthly distance for 2025" }),
  ).toBeVisible();
  snapshot = await expectChartsPainted(page, 2);
  expect(
    snapshot.verified &&
      snapshot.charts.some(
        (chart) => chart.label === "Monthly distance for 2025",
      ),
  ).toBe(true);
});

test("public media tab bar charts paint with series data on first render", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  // Grapher's startup is no longer the archive default; opt in (ADR 0014).
  await useDesignLanguage(page, "grapher");
  // This page mounts the shared theme-ui BarChart through
  // PublicMediaCharts.svelte — not MediaBarChart, which only the cockpit
  // /library view (grapher/Media.svelte) renders and which has its own test
  // below.
  // The media rows follow the PublicMediaEntry contract (date, basis,
  // precision) the same way public-media-charts.spec.ts builds them.
  await page.route("**/public/v1/meta*", (route) =>
    route.fulfill({
      json: {
        generated_at: "2026-08-14T12:00:00Z",
        years: [
          { year: 2026, activities: 2, books: 1, anime: 5, games: 3, manga: 3 },
          { year: 2025, activities: 1, books: 2, anime: 2, games: 1, manga: 1 },
        ],
        undated: { books: 0, anime: 0, games: 0, manga: 0 },
        score_buckets: {
          anime: {
            "2026": [0, 1, 0, 0, 2, 0, 0, 0, 0, 1],
            all: [0, 2, 0, 0, 2, 0, 0, 0, 0, 3],
          },
        },
        score_unrated: { anime: { "2026": 2, all: 4 } },
      },
    }),
  );
  const animeRows = [
    "day 2026-03-04 anime_season 28",
    "month 2026-05-01 movie 1",
    "month 2026-06-15 anime_season 12",
    "year 2026-01-01 ova 1",
    "day 2026-02-10 movie 24",
  ].map((spec, index) => {
    const [precision, date, format, total] = spec.split(" ");
    const progress = Number(total);
    return {
      id: `ani-${index + 1}`,
      title: `Synthetic anime ${index + 1}`,
      format,
      status: index === 4 ? ("in_progress" as const) : ("completed" as const),
      progress_units: progress,
      progress_total: progress,
      date,
      date_basis: index === 4 ? ("started" as const) : ("completed" as const),
      date_precision: precision,
    };
  });
  await page.route("**/public/v1/anime*", (route: Route) =>
    route.fulfill({ json: animeRows }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  await expect(
    page.getByRole("region", { name: "Anime completions by month" }),
  ).toBeVisible();
  await expectChartsPainted(page, 4);
});

test("cockpit library MediaBarCharts paint with series data on first render", async ({
  page,
}) => {
  // grapher/Media.svelte mounts MediaBarChart — the component the public
  // Anime tab does not render — on the signed-in /library view, for the
  // completions, score distribution and kind breakdown cards.
  await installLibraryFixtures(page);
  await page.goto("/library");
  await expect(
    page.getByRole("img", { name: "Completions by year" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Score distribution" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "By kind" })).toBeVisible();
  await expectChartsPainted(page, 3);
});

test("sleep timeline chart paints on a night detail's first render", async ({
  page,
}) => {
  await installNightFixtures(page);
  const sessionId = "synthetic-2026-08";
  await page.route(`**/api/v1/sleep/${sessionId}`, (route) =>
    route.fulfill({
      json: {
        id: sessionId,
        wake_date: "2026-08-14",
        started_at: "2026-08-13T22:00:00Z",
        ended_at: "2026-08-14T06:00:00Z",
        asleep_s: 25200,
        time_in_bed_s: 28800,
        efficiency: 0.875,
        deep_s: 3600,
        rem_s: 3600,
        is_main_sleep: true,
        source: "synthetic",
      },
    }),
  );
  const segments = [
    {
      stage: "awake",
      started_at: "2026-08-13T22:00:00Z",
      ended_at: "2026-08-13T23:00:00Z",
    },
    {
      stage: "core",
      started_at: "2026-08-13T23:00:00Z",
      ended_at: "2026-08-14T01:00:00Z",
    },
    {
      stage: "deep",
      started_at: "2026-08-14T01:00:00Z",
      ended_at: "2026-08-14T02:00:00Z",
    },
    {
      stage: "rem",
      started_at: "2026-08-14T02:00:00Z",
      ended_at: "2026-08-14T04:00:00Z",
    },
  ].map((segment, index) => ({ id: `seg-${index}`, seq: index, ...segment }));
  await page.route(`**/api/v1/sleep/${sessionId}/segments`, (route) =>
    route.fulfill({ json: segments }),
  );
  await page.goto(`/night/${sessionId}`);
  await expect(
    page.getByRole("img", {
      name: /Interactive main sleep sleep stage timeline/,
    }),
  ).toBeVisible();
  await expectChartsPainted(page, 1);
});

test("motion detail sample charts paint on first render", async ({ page }) => {
  const id = "00000000-0000-4000-8000-00000000a001";
  const minutes = [1, 2, 3, 4, 5, 6].map(
    (minute) => `2026-12-11T06:0${minute}:00Z`,
  );
  const samplings = minutes.flatMap((ts, index) => [
    {
      id: `heart_rate-${ts}`,
      sampling_type: "heart_rate",
      ts,
      value: 140 + index * 4,
      unit: "count/min",
    },
    {
      id: `running_power-${ts}`,
      sampling_type: "running_power",
      ts,
      value: 180 + index * 6,
      unit: "W",
    },
    {
      id: `stride_length-${ts}`,
      sampling_type: "stride_length",
      ts,
      value: 1.02 + index * 0.02,
      unit: "m",
    },
    {
      id: `active_energy-${ts}`,
      sampling_type: "active_energy",
      ts,
      value: 11.5 - index * 0.5,
      unit: "kcal",
    },
  ]);
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const payloads: Record<string, unknown> = {
      [`/api/v1/activities/${id}`]: {
        id,
        title: "Synthetic treadmill run",
        sport_type: "run",
        started_at: "2026-12-11T06:00:00Z",
        ended_at: "2026-12-11T06:06:30Z",
        timezone: "Asia/Tokyo",
        distance_m: 4200,
        duration_s: 390,
        moving_time_s: 372,
        avg_hr: 155,
        max_hr: 165,
        avg_pace_s_per_km: 92.86,
        source_kind: "apple_health",
        first_raw_file_id: "synthetic-raw",
        created_at: "2026-12-11T07:00:00Z",
        updated_at: "2026-12-11T07:00:00Z",
      },
      [`/api/v1/activities/${id}/route`]: [],
      [`/api/v1/activities/${id}/samplings`]: samplings,
      [`/api/v1/activities/${id}/laps`]: [],
    };
    if (!(path in payloads))
      return route.fulfill({ status: 404, json: { error: "Unknown read" } });
    return route.fulfill({ json: payloads[path] });
  });
  // Registered after the payload routes, so the session route wins over the
  // generic handler above (the last registered match takes precedence).
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    display_name: "Synthetic owner",
  });
  await page.goto(`/motion/${id}`);
  await expect(
    page.getByRole("heading", { name: "Synthetic treadmill run" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Running power across the record" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Stride length across the record" }),
  ).toBeVisible();
  await expectChartsPainted(page, 4);
});

test("reports charts paint at first render and repaint after a month switch", async ({
  page,
}) => {
  await installReportsFixtures(page);
  await page.goto("/reports?date=2026-08");
  await expect(
    page.getByText("Observed: 2026-08", { exact: true }),
  ).toBeVisible();
  // The trend window's sleep and media sources observe nothing in this
  // fixture, so those two trend series are legitimately all-null and are
  // exempted by their accessible name; the movement trend and the observed
  // month's distance charts carry data and are asserted below.
  let snapshot = await expectChartsPainted(page, 4, {
    allowEmptySeriesLabels: [/^Average asleep chart/, /^Events chart/],
  });
  expectPaintedDistanceCharts(snapshot);

  await page
    .getByRole("combobox", { name: "Filter by month" })
    .selectOption("9");
  await expect(
    page.getByText("Observed: 2026-09", { exact: true }),
  ).toBeVisible();
  snapshot = await expectChartsPainted(page, 4, {
    allowEmptySeriesLabels: [/^Average asleep chart/, /^Events chart/],
  });
  expectPaintedDistanceCharts(snapshot);
});
