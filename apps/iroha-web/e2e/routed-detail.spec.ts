import { expect, test } from "@playwright/test";
import { inspectPilotCharts } from "./pilot-charts";
import { fakeSession } from "./session";

// A long GPS walk with a stop: the drift fixes while standing still must not
// stretch the pace axis, and minute-sampled heart rate must draw as a line.
test("a routed walk with a stop keeps a readable pace axis", async ({
  page,
}) => {
  const id = "00000000-0000-4000-8000-00000000b001";
  const start = Date.UTC(2026, 11, 11, 6);
  const at = (s: number) => new Date(start + s * 1000).toISOString();
  const route = Array.from({ length: 3600 }, (_, s) => ({
    seq: s,
    ts: at(s),
    lat: 35 + s * 0.00001,
    lon: 139,
    elevation_m: 5 + Math.sin(s / 90) * 3,
    speed_mps: s >= 1500 && s < 1800 ? 0.00015 : 1.5 + Math.sin(s / 40) * 0.2,
  }));
  const samplings = Array.from({ length: 60 }, (_, minute) => ({
    id: `hr-${minute}`,
    sampling_type: "heart_rate",
    ts: at(minute * 60),
    value: 115 + (minute % 7),
    unit: "count/min",
  }));
  const payloads: Record<string, unknown> = {
    [`/api/v1/activities/${id}`]: {
      id,
      title: "Synthetic walk",
      sport_type: "walk",
      started_at: at(0),
      ended_at: at(3600),
      timezone: "Asia/Tokyo",
      distance_m: 4000,
      duration_s: 3600,
      source_kind: "apple_health",
      first_raw_file_id: "synthetic-raw",
      created_at: at(3600),
      updated_at: at(3600),
    },
    [`/api/v1/activities/${id}/route`]: route,
    [`/api/v1/activities/${id}/samplings`]: samplings,
    [`/api/v1/activities/${id}/laps`]: [],
  };
  await page.route(/^https:\/\//, (request) => request.abort());
  await page.route("**/api/v1/**", (request) => {
    const path = new URL(request.request().url()).pathname;
    return path in payloads
      ? request.fulfill({ json: payloads[path] })
      : request.fulfill({ status: 404, json: { error: "Unknown read" } });
  });
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    display_name: "Synthetic owner",
  });
  // Samples land after the route has painted, so heart rate joins a chart
  // that already has a pace and an elevation axis.
  let releaseSamples = () => {};
  const held = new Promise<void>((resolve) => (releaseSamples = resolve));
  await page.route(`**/api/v1/activities/${id}/samplings*`, async (request) => {
    await held;
    await request.fulfill({ json: samplings });
  });
  await page.goto(`/motion/${id}`);
  const routeOnly = page.getByRole("region", {
    name: "Effort across the record",
  });
  await expect(routeOnly.locator("canvas")).toBeVisible();
  releaseSamples();
  const panel = page.getByRole("region", {
    name: "Pace and heart rate across the record",
  });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("30 s rolling mean, blank where stopped");

  const snapshot = await page.evaluate(inspectPilotCharts);
  expect(snapshot.verified).toBe(true);
  if (!snapshot.verified) return;
  const fused = snapshot.charts.find((chart) =>
    chart.label?.startsWith("Synchronized activity chart"),
  )!;
  // Series address axes by position, so this order is what keeps each line on
  // its own scale.
  expect(fused.yAxis.map((axis) => axis.name)).toEqual([
    "Pace / km",
    "HR",
    "Elev.",
  ]);
  const { series } = fused;
  const pace = series.find((entry) => entry.name === "Pace / km");
  const values = (pace?.data as [number, number | null][]).map(([, y]) => y);
  expect(values[1650]).toBeNull();
  expect(Math.max(...values.map((y) => y ?? 0))).toBeLessThanOrEqual(1200);
  expect(series.find((entry) => entry.name === "Heart rate")).toMatchObject({
    connectNulls: true,
  });
  await panel.screenshot({ path: test.info().outputPath("panel.png") });
});
