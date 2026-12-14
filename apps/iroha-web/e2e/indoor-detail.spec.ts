import { test, expect, type Page } from "@playwright/test";
import { fakeSession } from "./session";

// The indoor-run detail slice: a routeless activity reads its laps, its own
// pace and heart-rate samples, and plain summary tiles, and never renders an
// empty map. A routed record keeps its map and panel order.
const indoorId = "00000000-0000-4000-8000-00000000a001";
const outdoorId = "00000000-0000-4000-8000-00000000b002";

function distanceSampling(ts: string, value: number) {
  return {
    id: `distance-${ts}`,
    sampling_type: "distance",
    ts,
    value,
    unit: "km",
  };
}

function heartSampling(ts: string, value: number) {
  return {
    id: `heart_rate-${ts}`,
    sampling_type: "heart_rate",
    ts,
    value,
    unit: "count/min",
  };
}

// One sample per minute: 0.7 km per minute over six minutes (4.2 km total).
const indoorSamplings = [
  distanceSampling("2026-12-11T06:01:00Z", 0.7),
  distanceSampling("2026-12-11T06:02:00Z", 0.7),
  distanceSampling("2026-12-11T06:03:00Z", 0.7),
  distanceSampling("2026-12-11T06:04:00Z", 0.7),
  distanceSampling("2026-12-11T06:05:00Z", 0.7),
  distanceSampling("2026-12-11T06:06:00Z", 0.7),
  heartSampling("2026-12-11T06:01:00Z", 142),
  heartSampling("2026-12-11T06:02:00Z", 150),
  heartSampling("2026-12-11T06:03:00Z", 156),
  heartSampling("2026-12-11T06:04:00Z", 158),
  heartSampling("2026-12-11T06:05:00Z", 162),
  heartSampling("2026-12-11T06:06:00Z", 165),
];

const indoorActivity = {
  id: indoorId,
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
};

const outdoorActivity = {
  ...indoorActivity,
  id: outdoorId,
  title: "Synthetic park run",
};

const outdoorRoute = [
  {
    seq: 0,
    ts: "2026-12-11T06:00:00Z",
    lat: 35.6812,
    lon: 139.7671,
    distance_m: 0,
    elevation_m: 12,
  },
  {
    seq: 1,
    ts: "2026-12-11T06:01:00Z",
    lat: 35.6822,
    lon: 139.7681,
    distance_m: 1400,
    elevation_m: 14,
    heart_rate: 148,
  },
  {
    seq: 2,
    ts: "2026-12-11T06:02:00Z",
    lat: 35.6832,
    lon: 139.7691,
    distance_m: 2800,
    elevation_m: 15,
    heart_rate: 152,
  },
];

async function installDetailFixtures(page: Page, id: string) {
  const indoor = id === indoorId;
  const payloads: Record<string, unknown> = {
    [`/api/v1/activities/${id}`]: indoor ? indoorActivity : outdoorActivity,
    [`/api/v1/activities/${id}/route`]: indoor ? [] : outdoorRoute,
    [`/api/v1/activities/${id}/samplings`]: indoor
      ? indoorSamplings
      : [heartSampling("2026-12-11T06:01:00Z", 148)],
    [`/api/v1/activities/${id}/laps`]: [],
  };
  const unknown: string[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!(path in payloads)) {
      unknown.push(path);
      return route.fulfill({
        status: 404,
        json: { error: "Unknown fixture read" },
      });
    }
    return route.fulfill({ json: payloads[path] });
  });
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    display_name: "Synthetic owner",
  });
  return { unknown };
}

test("indoor run detail: laps first, samples charts, tiles, no map", async ({
  page,
}) => {
  const fixture = await installDetailFixtures(page, indoorId);
  await page.goto(`/motion/${indoorId}`);

  await expect(
    page.getByRole("heading", { name: "Synthetic treadmill run" }),
  ).toBeVisible();

  // No empty map: the route panel is not rendered at all for a routeless record.
  await expect(page.getByText("Recorded route", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator(".canonical-route-panel")).toHaveCount(0);

  // The laps table is the first panel after the summary tiles.
  const article = page.locator("article.grapher-detail");
  const panelOrder = await article.evaluate((root) =>
    [...root.querySelectorAll("h2")].map((heading) =>
      heading.textContent?.trim(),
    ),
  );
  const focalIndex = panelOrder.indexOf("Session summary");
  expect(panelOrder.slice(focalIndex + 1, focalIndex + 3)).toEqual([
    "Lap chart",
    "Heart rate across the record",
  ]);

  // Summary tiles say what they are, with a visible Indoor marker.
  const summary = article.locator("section.focal-band");
  for (const label of [
    "Elapsed time",
    "Moving time",
    "Average pace",
    "Average HR",
    "Max HR",
    "Source",
  ]) {
    await expect(
      summary.locator("dt", { hasText: label }).first(),
    ).toBeVisible();
  }
  await expect(page.getByText("Indoor", { exact: true }).first()).toBeVisible();

  // The splits table is the centrepiece: kilometer splits derived from the
  // run's own distance samples, with average HR where the samples allow.
  const lapsTable = page.getByRole("table", { name: "Activity laps" });
  await expect(lapsTable.getByRole("row")).toHaveCount(4); // header + 3 splits
  await expect(lapsTable).toContainText("Avg HR");

  // The pace chart is the per-lap bar chart in the splits panel; the heart
  // rate chart runs over elapsed time, with no empty pace or elevation axes.
  const paceChart = page.getByRole("region", { name: "Pace / km by lap" });
  await expect(paceChart).toBeVisible();
  await expect(paceChart.locator("canvas").first()).toBeVisible();
  const chart = page.locator("section.activity-detail-chart");
  await expect(chart).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Heart rate across the record" }),
  ).toBeVisible();
  await expect(chart.locator("canvas").first()).toBeVisible();
  await expect(chart.getByText("Elev.")).toHaveCount(0);
  await chart.getByText("View activity data").click();
  await expect(chart.locator("th", { hasText: "Time (min)" })).toBeVisible();
  await expect(
    chart.getByRole("cell").filter({ hasText: "bpm" }).first(),
  ).toBeVisible();

  // The whole document stays inside a 390px phone viewport: no horizontal
  // scroll, and a full-page capture is exactly 390px wide (the PNG IHDR
  // width at byte 16), not the 992px-wide capture a stale chart canvas
  // used to force.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "Synthetic treadmill run" }),
  ).toBeVisible();
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(scrollWidth).toBeLessThanOrEqual(390);
  const shot = await page.screenshot({ fullPage: true });
  expect(shot.readUInt32BE(16)).toBeLessThanOrEqual(390);

  expect(fixture.unknown).toEqual([]);
});

test("indoor and outdoor detail screenshots across widths and color schemes", async ({
  page,
}, testInfo) => {
  for (const [label, id] of [
    ["indoor", indoorId],
    ["outdoor", outdoorId],
  ] as const) {
    await installDetailFixtures(page, id);
    await page.goto(`/motion/${id}`);
    await expect(
      page.getByRole("heading", { name: /Synthetic (treadmill|park) run/ }),
    ).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const [size, viewport] of [
        ["1280", { width: 1280, height: 900 }],
        ["390", { width: 390, height: 844 }],
      ] as const) {
        await page.setViewportSize(viewport);
        await expect(
          page.getByRole("heading", { name: "Session summary" }),
        ).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(`${label}-${size}-${colorScheme}.png`),
          fullPage: true,
        });
      }
    }
  }
});

test("outdoor run detail keeps its route map", async ({ page }) => {
  await installDetailFixtures(page, outdoorId);
  await page.goto(`/motion/${outdoorId}`);
  await expect(
    page.getByRole("heading", { name: "Synthetic park run" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recorded route" }),
  ).toBeVisible();
  await expect(page.locator(".canonical-route-panel .map")).toBeVisible();
  // The routed page keeps its original order: map and charts before laps.
  const article = page.locator("article.grapher-detail");
  const panelOrder = await article.evaluate((root) =>
    [...root.querySelectorAll("h2")].map((heading) =>
      heading.textContent?.trim(),
    ),
  );
  const focalIndex = panelOrder.indexOf("Session summary");
  expect(panelOrder[focalIndex + 1]).toBe("Recorded route");
  expect(panelOrder.indexOf("Lap chart")).toBeGreaterThan(
    panelOrder.indexOf("Heart rate across the record"),
  );

  // The routed page also stays inside a 390px phone viewport.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "Recorded route" }),
  ).toBeVisible();
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(scrollWidth).toBeLessThanOrEqual(390);
  const shot = await page.screenshot({ fullPage: true });
  expect(shot.readUInt32BE(16)).toBeLessThanOrEqual(390);
});
