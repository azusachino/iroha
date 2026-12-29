// Slice 60: the cockpit's Motion record detail (/motion/[id]) under the
// stored Almanac language. With `almanac` stored the page renders the
// Almanac composition — the paper-and-ink broadsheet with the
// `data-composition="almanac-activity-detail"` hook, the same summary
// figures, laps table, charts, route map and exact-record evidence with the
// same accessible names Grapher's page has, no Grapher tile class anywhere,
// and no horizontal overflow at 390px — for a routeless indoor record and a
// routed one alike. With nothing stored the page renders Grapher's
// composition unchanged; that capture is also the state the lane measures
// at base and head for Grapher parity.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { storeAlmanac } from "./almanac-run-fixtures";
import { fakeSession } from "./session";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac detail page and the
// unchanged Grapher detail page without rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function capture(page: Page, name: string) {
  return shotsDir
    ? (mkdirSync(shotsDir, { recursive: true }),
      page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true }))
    : Promise.resolve();
}

const indoorId = "60000000-0000-4000-8000-00000000a001";
const outdoorId = "60000000-0000-4000-8000-00000000b002";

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

function seriesSampling(type: string, ts: string, value: number, unit: string) {
  return { id: `${type}-${ts}`, sampling_type: type, ts, value, unit };
}

// One sample per minute: 0.7 km per minute over six minutes (4.2 km total),
// the same shape the indoor detail slice fixtures use, so the record's
// derived lap splits span the whole run.
const indoorMinutes = [
  "2026-12-11T06:01:00Z",
  "2026-12-11T06:02:00Z",
  "2026-12-11T06:03:00Z",
  "2026-12-11T06:04:00Z",
  "2026-12-11T06:05:00Z",
  "2026-12-11T06:06:00Z",
];

const indoorSamplings = [
  ...indoorMinutes.map((ts) => distanceSampling(ts, 0.7)),
  ...indoorMinutes.map((ts, index) => heartSampling(ts, 142 + index * 5)),
  ...indoorMinutes.map((ts, index) =>
    seriesSampling("running_power", ts, 180 + index * 6, "W"),
  ),
  ...indoorMinutes.map((ts, index) =>
    seriesSampling("stride_length", ts, 1.02 + index * 0.02, "m"),
  ),
  ...indoorMinutes.map((ts, index) =>
    seriesSampling("active_energy", ts, 11.5 - index * 0.5, "kcal"),
  ),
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

const outdoorLaps = [
  {
    id: "lap-1",
    lap_no: 1,
    distance_m: 2100,
    duration_s: 195,
    avg_hr: 150,
    avg_pace_s_per_km: 92.86,
  },
  {
    id: "lap-2",
    lap_no: 2,
    distance_m: 2100,
    duration_s: 195,
    avg_hr: 160,
    avg_pace_s_per_km: 92.86,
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
    [`/api/v1/activities/${id}/laps`]: indoor ? [] : outdoorLaps,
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

test("almanac stored: an indoor record renders the Almanac detail with working charts and laps", async ({
  page,
}) => {
  const { unknown } = await installDetailFixtures(page, indoorId);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto(`/motion/${indoorId}`);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The Almanac composition, once, with no Grapher tile class anywhere.
  const composition = page.locator(
    '[data-composition="almanac-activity-detail"]',
  );
  await expect(composition).toHaveCount(1);
  await expect(page.locator(".grapher-detail")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(0);
  await expect(page.locator(".focal-band")).toHaveCount(0);
  await expect(page.locator(".stat-tile")).toHaveCount(0);

  // Exactly one h1 — the record's title — over the navigation the page owns.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Synthetic treadmill run");
  await expect(
    page.getByRole("link", { name: "← Back to Motion" }),
  ).toBeVisible();

  // The routeless record says so, with the same wording Grapher's badge has.
  const indoorStamp = page.getByText("Indoor", { exact: true }).first();
  await expect(indoorStamp).toBeVisible();
  await expect(indoorStamp).toHaveAttribute(
    "title",
    "No GPS route: this record reads its own samples",
  );

  // The summary's ruled figures carry Grapher's labels and values.
  const summary = page.getByRole("region", {
    name: "Session summary",
    exact: true,
  });
  await expect(summary).toBeVisible();
  for (const [label, value] of [
    ["Distance", "4.20 km"],
    ["Elapsed time", "6:30"],
    ["Moving time", "6:12"],
    ["Average pace", "1:33 /km"],
    ["Average HR", "155 bpm"],
    ["Max HR", "165 bpm"],
    ["Source", "Apple Health"],
  ] as const) {
    const figure = summary.locator(".stat", { hasText: label });
    await expect(figure).toBeVisible();
    await expect(figure.getByText(value, { exact: true })).toBeVisible();
  }

  // Seven figures wrap at four columns: the fifth starts the second row, so
  // its label lines up under the first and it draws no divider.
  const figures = summary.locator(".stat");
  const labels = summary.locator(".stat-key");
  const first = (await labels.nth(0).boundingBox())!;
  const fifth = (await labels.nth(4).boundingBox())!;
  expect(fifth.y).toBeGreaterThan(first.y);
  expect(fifth.x).toBe(first.x);
  await expect(figures.nth(4)).toHaveCSS("border-left-width", "0px");
  await expect(figures.nth(5)).toHaveCSS("border-left-width", "1px");

  // No map for a routeless record, in either language.
  await expect(page.getByText("Recorded route", { exact: true })).toHaveCount(
    0,
  );

  // The laps table is the derived splits centrepiece, with Grapher's names.
  const lapsTable = page.getByRole("table", { name: "Activity laps" });
  await expect(lapsTable).toBeVisible();
  const lapRows = lapsTable.getByRole("row");
  await expect(lapRows).toHaveCount(4); // header + 3 derived splits
  for (const header of ["Lap", "Distance", "Duration", "Pace", "Avg HR"]) {
    await expect(
      lapsTable.getByRole("columnheader", { name: header }),
    ).toBeVisible();
  }
  const splitsTotalM = await lapRows.evaluateAll((rows) =>
    rows.slice(1).reduce((sum, row) => {
      const match = /([\d.]+)\s*(km|m)/.exec(row.cells[1]?.textContent ?? "");
      if (!match) return sum;
      const value = Number.parseFloat(match[1]);
      return sum + (match[2] === "km" ? value * 1000 : value);
    }, 0),
  );
  expect(Math.abs(splitsTotalM - 4200)).toBeLessThanOrEqual(1);
  await expect(
    page
      .getByRole("region", { name: "Pace / km by lap" })
      .locator("canvas")
      .first(),
  ).toBeVisible();

  // The fused measurements chart draws with its derived-pace caption, and
  // its data table opens through the same control.
  const chart = page.locator("section.activity-detail-chart");
  await expect(chart).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Pace and heart rate across the record",
    }),
  ).toBeVisible();
  await expect(chart.locator("canvas").first()).toBeVisible();
  await expect(
    chart.getByText(
      "Pace from the run's distance samples: consecutive deltas, 30 s rolling mean",
    ),
  ).toBeVisible();
  await chart.getByText("View activity data").click();
  await expect(chart.locator("th", { hasText: "Time (min)" })).toBeVisible();

  // The run's other per-sample streams keep their elapsed-time panels.
  for (const heading of [
    "Running power across the record",
    "Stride length across the record",
    "Active energy across the record",
  ]) {
    const panel = page.locator("section.activity-sample-chart", {
      has: page.getByRole("heading", { name: heading }),
    });
    await expect(panel).toBeVisible();
    await expect(panel.locator("canvas").first()).toBeVisible();
  }

  // The exact record's ruled figures keep Grapher's evidence values.
  const evidence = page.getByRole("region", {
    name: "Exact record",
    exact: true,
  });
  await expect(evidence).toBeVisible();
  for (const [label, value] of [
    ["Samples", "30"],
    ["Moving time", "6:12"],
    ["Maximum HR", "165 bpm"],
    ["Route points", "0"],
  ] as const) {
    const figure = evidence.locator(".stat", { hasText: label });
    await expect(figure).toBeVisible();
    await expect(figure.getByText(value, { exact: true })).toBeVisible();
  }

  await capture(page, "motion-indoor-1280-light");
  expect(unknown).toEqual([]);
});

test("almanac stored: a routed record keeps its map, charts and measured laps in Grapher's order", async ({
  page,
}) => {
  const { unknown } = await installDetailFixtures(page, outdoorId);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto(`/motion/${outdoorId}`);

  const composition = page.locator(
    '[data-composition="almanac-activity-detail"]',
  );
  await expect(composition).toHaveCount(1);
  await expect(composition.getByText("Indoor", { exact: true })).toHaveCount(0);

  // The route panel is the page's own; under Almanac it reads on the paper.
  await expect(
    page.getByRole("heading", { name: "Recorded route" }),
  ).toBeVisible();
  await expect(page.locator(".canonical-route-panel .map")).toBeVisible();
  await expect(page.getByText("3 GPS fixes")).toBeVisible();

  // Same panel order as Grapher: summary, route, measurements, laps, record.
  const panelOrder = await composition.evaluate((root) =>
    [...root.querySelectorAll("h2")].map((heading) =>
      heading.textContent?.trim(),
    ),
  );
  expect(panelOrder).toEqual([
    "Session summary",
    "Recorded route",
    "Pace and heart rate across the record",
    "Lap chart",
    "Exact record",
  ]);

  // The splits table: the routed record reads route-derived splits (the
  // page's own displayLapsFor prefers them when a route line exists), and
  // the panel says so.
  await expect(
    page.getByText("Route-derived intervals", { exact: true }),
  ).toBeVisible();
  const lapsTable = page.getByRole("table", { name: "Activity laps" });
  const firstLapCells = await lapsTable
    .getByRole("row")
    .nth(1)
    .locator("th, td")
    .allTextContents();
  expect(firstLapCells.map((cell) => cell.trim())).toEqual([
    "1",
    "1.40 km",
    "1:00",
    "0:43 /km",
    "148 bpm",
  ]);

  await capture(page, "motion-outdoor-1280-light");
  expect(unknown).toEqual([]);
});

for (const [label, id] of [
  ["indoor", indoorId],
  ["outdoor", outdoorId],
] as const) {
  test(`almanac stored, 390px dark: ${label} detail holds the broadsheet with no overflow`, async ({
    page,
  }) => {
    await installDetailFixtures(page, id);
    await storeAlmanac(page);
    const viewport = { width: 390, height: 844 } satisfies ViewportSize;
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

    await page.goto(`/motion/${id}`);

    const composition = page.locator(
      '[data-composition="almanac-activity-detail"]',
    );
    await expect(composition).toHaveCount(1);
    await expect(page.locator(".grapher-detail")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Session summary" }),
    ).toBeVisible();

    // Both scroll widths: the body's scrollWidth can exceed the document
    // element's, and a full-page capture follows the wider one.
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

    // Every laps-table column is reachable: no cut edge at the phone width.
    const lapsTable = page.getByRole("table", { name: "Activity laps" });
    await expect(lapsTable).toBeVisible();
    for (const header of ["Lap", "Distance", "Duration", "Pace", "Avg HR"]) {
      const box = (await lapsTable
        .getByRole("columnheader", { name: header })
        .boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
    }

    await capture(page, `motion-${label}-390-dark`);
  });
}

test("with grapher stored, the detail renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installDetailFixtures(page, indoorId);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto(`/motion/${indoorId}`);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  const article = page.locator("article.grapher-detail");
  await expect(article).toBeVisible();
  await expect(
    article.getByRole("heading", { name: "Synthetic treadmill run" }),
  ).toBeVisible();
  await expect(
    page.locator('[data-composition="almanac-activity-detail"]'),
  ).toHaveCount(0);

  // The Grapher side of the parity measure: the same full-page capture at
  // base and head must hold the same pixels.
  await capture(page, "motion-detail-grapher-nothing-stored");
});
