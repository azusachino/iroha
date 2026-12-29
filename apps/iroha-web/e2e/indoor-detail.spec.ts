import { test, expect, type Page } from "@playwright/test";
import { fakeSession } from "./session";
import { useDesignLanguage } from "./design-language";

// These specs pin Grapher's markup; Almanac is the default (ADR 0014).
test.beforeEach(({ page }) => useDesignLanguage(page, "grapher"));

// The indoor-run detail slice: a routeless activity reads its laps, its own
// pace and heart-rate samples, and plain summary tiles, and never renders an
// empty map. A routed record keeps its map and panel order.
const indoorId = "00000000-0000-4000-8000-00000000a001";
const outdoorId = "00000000-0000-4000-8000-00000000b002";
// One GPS fix is not a route line: the page's single indoor decision must
// treat this record like the routeless one (badge, laps first, HR chart).
const onePointId = "00000000-0000-4000-8000-00000000c003";
// Neither pace nor heart rate: the fused chart cannot draw, yet the run's
// own power stream still gets its elapsed-time panel.
const powerOnlyId = "00000000-0000-4000-8000-00000000d004";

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

// One sample per minute: 0.7 km per minute over six minutes (4.2 km total).
const indoorMinutes = [
  "2026-12-11T06:01:00Z",
  "2026-12-11T06:02:00Z",
  "2026-12-11T06:03:00Z",
  "2026-12-11T06:04:00Z",
  "2026-12-11T06:05:00Z",
  "2026-12-11T06:06:00Z",
];

const indoorHeartRates = [142, 150, 156, 158, 162, 165];

const indoorSamplings = [
  ...indoorMinutes.map((ts) => distanceSampling(ts, 0.7)),
  ...indoorMinutes.map((ts, index) =>
    heartSampling(ts, indoorHeartRates[index]),
  ),
  // The run also carries its own power, stride and energy streams, as the
  // Apple Health parser stores them for a watch workout.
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

const onePointActivity = {
  ...indoorActivity,
  id: onePointId,
  title: "Synthetic one-fix run",
};

const powerOnlyActivity = {
  ...indoorActivity,
  id: powerOnlyId,
  title: "Synthetic power-only run",
};

// Three recorded power samples and nothing else: no distance, no speed, no
// heart rate — the shape of a stream set the fused chart cannot render.
const powerOnlySamplings = indoorMinutes
  .slice(0, 3)
  .map((ts, index) =>
    seriesSampling("running_power", ts, 190 + index * 10, "W"),
  );

// Exactly one finite GPS fix: hasRouteLineFor needs two, so this record has
// no route line even though the route stream is non-empty.
const onePointRoute = [
  {
    seq: 0,
    ts: "2026-12-11T06:00:00Z",
    lat: 35.6812,
    lon: 139.7671,
    distance_m: 0,
  },
];

const onePointLaps = [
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
  const onePoint = id === onePointId;
  const powerOnly = id === powerOnlyId;
  const payloads: Record<string, unknown> = {
    [`/api/v1/activities/${id}`]: indoor
      ? indoorActivity
      : onePoint
        ? onePointActivity
        : powerOnly
          ? powerOnlyActivity
          : outdoorActivity,
    [`/api/v1/activities/${id}/route`]:
      indoor || powerOnly ? [] : onePoint ? onePointRoute : outdoorRoute,
    [`/api/v1/activities/${id}/samplings`]: indoor
      ? indoorSamplings
      : powerOnly
        ? powerOnlySamplings
        : [heartSampling("2026-12-11T06:01:00Z", 148)],
    [`/api/v1/activities/${id}/laps`]: onePoint ? onePointLaps : [],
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

  // The laps table is the first panel after the summary tiles, followed by
  // the fused pace/heart-rate chart and one panel per extra sample series.
  const article = page.locator("article.grapher-detail");
  const panelOrder = await article.evaluate((root) =>
    [...root.querySelectorAll("h2")].map((heading) =>
      heading.textContent?.trim(),
    ),
  );
  const focalIndex = panelOrder.indexOf("Session summary");
  expect(panelOrder.slice(focalIndex + 1, focalIndex + 6)).toEqual([
    "Lap chart",
    "Pace and heart rate across the record",
    "Running power across the record",
    "Stride length across the record",
    "Active energy across the record",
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

  // The splits table is the centrepiece: the four derived columns exist and
  // the values are the ones the samples support. Lap 1 now covers the run's
  // first stretch (the series opens at distance 0), so the three splits sum
  // to the Distance tile's 4.20 km, each 1.40 km over two minutes.
  const lapsTable = page.getByRole("table", { name: "Activity laps" });
  const lapRows = lapsTable.getByRole("row");
  await expect(lapRows).toHaveCount(4); // header + 3 splits
  for (const header of ["Lap", "Distance", "Duration", "Pace", "Avg HR"]) {
    await expect(
      lapsTable.getByRole("columnheader", { name: header }),
    ).toBeVisible();
  }
  const firstLapCells = await lapRows
    .nth(1)
    .locator("th, td")
    .allTextContents();
  expect(firstLapCells.map((cell) => cell.trim())).toEqual([
    "1",
    "1.40 km",
    "2:00",
    "1:26 /km",
    "146 bpm",
  ]);
  const splitsTotalM = await lapRows.evaluateAll((rows) =>
    rows.slice(1).reduce((sum, row) => {
      const match = /([\d.]+)\s*(km|m)/.exec(row.cells[1]?.textContent ?? "");
      if (!match) return sum;
      const value = Number.parseFloat(match[1]);
      return sum + (match[2] === "km" ? value * 1000 : value);
    }, 0),
  );
  expect(Math.abs(splitsTotalM - 4200)).toBeLessThanOrEqual(1);

  // The pace chart is the per-lap bar chart in the splits panel; the heart
  // rate chart runs over elapsed time and now carries the derived pace line
  // beside it, with its honest provenance caption and no empty elevation
  // axis. 0.7 km per minute is 11.667 m/s, so every pace point reads 1:26.
  const paceChart = page.getByRole("region", { name: "Pace / km by lap" });
  await expect(paceChart).toBeVisible();
  await expect(paceChart.locator("canvas").first()).toBeVisible();
  const chart = page.locator("section.activity-detail-chart");
  await expect(chart).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Pace and heart rate across the record",
    }),
  ).toBeVisible();
  await expect(chart.locator("canvas").first()).toBeVisible();
  await expect(chart.getByText("Elev.")).toHaveCount(0);
  await expect(
    chart.getByText(
      "Pace from the run's distance samples: consecutive deltas, 30 s rolling mean",
    ),
  ).toBeVisible();
  await chart.getByText("View activity data").click();
  await expect(chart.locator("th", { hasText: "Time (min)" })).toBeVisible();
  await expect(
    chart.getByRole("cell").filter({ hasText: "bpm" }).first(),
  ).toBeVisible();
  await expect(
    chart.getByRole("cell").filter({ hasText: "1:26" }).first(),
  ).toBeVisible();

  // Each extra per-sample series the run carries charts over elapsed time in
  // its own panel, captioned with where its values come from, and the unit
  // names itself on the caption and the data table's column.
  for (const [heading, caption, summary, axisHeader, lastValue] of [
    [
      "Running power across the record",
      "Recorded running power samples (W), exact values",
      "View power data",
      "Power (W)",
      "210 W",
    ],
    [
      "Stride length across the record",
      "Recorded stride length samples (m), exact values",
      "View stride data",
      "Stride (m)",
      "1.1 m",
    ],
    [
      "Active energy across the record",
      "Recorded active energy samples (kcal), exact values",
      "View energy data",
      "Energy (kcal)",
      "9.0 kcal",
    ],
  ] as const) {
    const panel = page.locator("section.activity-sample-chart", {
      has: page.getByRole("heading", { name: heading }),
    });
    await expect(panel).toBeVisible();
    await expect(panel.locator("canvas").first()).toBeVisible();
    await expect(panel.getByText(caption)).toBeVisible();
    await panel.getByText(summary).click();
    await expect(
      panel.getByRole("columnheader", { name: axisHeader }),
    ).toBeVisible();
    await expect(
      panel.getByRole("cell").filter({ hasText: lastValue }).first(),
    ).toBeVisible();
  }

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

  // Every laps-table column is reachable at 390px: the compact table fits
  // its container whole (no horizontal scroll), so all five headers sit
  // inside the viewport instead of clipping behind a cut edge.
  const lapScroll = page.getByRole("region", { name: "Activity laps" });
  const overflow = await lapScroll.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
  for (const header of ["Lap", "Distance", "Duration", "Pace", "Avg HR"]) {
    const box = (await lapsTable
      .getByRole("columnheader", { name: header })
      .boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
  }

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
    panelOrder.indexOf("Pace and heart rate across the record"),
  );
  // A routed record renders exactly as before: no derived-pace caption and
  // no extra sample panels, even though the stream request now asks for
  // power, stride and energy too.
  await expect(page.locator("section.activity-sample-chart")).toHaveCount(0);
  await expect(
    page.getByText(
      "Pace from the run's distance samples: consecutive deltas, 30 s rolling mean",
    ),
  ).toHaveCount(0);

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

test("one GPS fix is not a route line: the record reads as indoor everywhere", async ({
  page,
}) => {
  await installDetailFixtures(page, onePointId);
  await page.goto(`/motion/${onePointId}`);
  await expect(
    page.getByRole("heading", { name: "Synthetic one-fix run" }),
  ).toBeVisible();

  // One decision for the whole page: the Indoor badge shows even though the
  // route stream carries a point, and the route panel stays unrendered.
  await expect(page.getByText("Indoor", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".canonical-route-panel")).toHaveCount(0);

  // The measured laps panel comes first, as it does for a routeless record.
  const article = page.locator("article.grapher-detail");
  const panelOrder = await article.evaluate((root) =>
    [...root.querySelectorAll("h2")].map((heading) =>
      heading.textContent?.trim(),
    ),
  );
  const focalIndex = panelOrder.indexOf("Session summary");
  expect(panelOrder[focalIndex + 1]).toBe("Lap chart");

  // The single fix is still reported exactly in the evidence grid.
  const evidence = await article.evaluate((root) => {
    const pairs: Record<string, string> = {};
    for (const pair of root.querySelectorAll(".evidence-grid dl div")) {
      const dt = pair.querySelector("dt")?.textContent?.trim();
      const dd = pair.querySelector("dd")?.textContent?.trim();
      if (dt) pairs[dt] = dd ?? "";
    }
    return pairs;
  });
  expect(evidence["Route points"]).toBe("1");

  // The effort chart runs over elapsed time, not over the lone GPS fix, and
  // the one-HR-sample record draws no extra sample panels.
  await expect(
    page.getByRole("heading", { name: "Heart rate across the record" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Running power across the record" }),
  ).toHaveCount(0);
});

test("a heart-rate-only indoor record captions no pace it does not plot", async ({
  page,
}) => {
  await installDetailFixtures(page, onePointId);
  await page.goto(`/motion/${onePointId}`);
  await expect(
    page.getByRole("heading", { name: "Synthetic one-fix run" }),
  ).toBeVisible();

  // The sampled heart-rate chart draws, but the record's samples carry no
  // distance or speed stream, so no pace line is plotted — and no pace
  // provenance caption may claim one.
  await expect(
    page.getByRole("heading", { name: "Heart rate across the record" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Pace from the run's (distance|speed) samples/),
  ).toHaveCount(0);
});

test("a power-only indoor record still draws its power panel", async ({
  page,
}) => {
  await installDetailFixtures(page, powerOnlyId);
  await page.goto(`/motion/${powerOnlyId}`);
  await expect(
    page.getByRole("heading", { name: "Synthetic power-only run" }),
  ).toBeVisible();

  // No pace and no heart rate: the fused chart cannot draw, yet the run's
  // own power stream still gets its elapsed-time panel, captioned with the
  // unit the samples carry.
  await expect(
    page.getByRole("heading", {
      name: "Pace and heart rate across the record",
    }),
  ).toHaveCount(0);
  const panel = page.locator("section.activity-sample-chart", {
    has: page.getByRole("heading", { name: "Running power across the record" }),
  });
  await expect(panel).toBeVisible();
  await expect(panel.locator("canvas").first()).toBeVisible();
  await expect(
    panel.getByText("Recorded running power samples (W), exact values"),
  ).toBeVisible();
});
