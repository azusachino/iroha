// Slice 66: the Almanac showcase's animated, non-bar charts. The owner asked
// (2026-12-15) for a progressive, non-bar rendering of the public showcase,
// so under the stored Almanac language no chart on the Run, Anime, Manga or
// Books tab may expose an ECharts bar series, every chart names its kind
// through the `data-chart-kind` hook, a below-fold chart's series has not
// drawn in before the chart scrolls into view and has after, and with
// `prefers-reduced-motion: reduce` the final state is present at once.
// Grapher's showcase keeps its bar charts; chart-lifecycle.spec.ts and the
// Grapher-pinned public specs keep pinning those.
import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import {
  installAlmanacMediaFixtures,
  storeAlmanac,
} from "./almanac-media-fixtures";
import { installAlmanacBooksFixtures } from "./almanac-books-fixtures";

/** The `data-chart-kind` hook every showcase chart carries, read off the DOM. */
async function chartKinds(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-chart-kind]")).map((el) =>
      el.getAttribute("data-chart-kind"),
    ),
  );
}

/** The one non-bar assertion the slice is about: every chart the inspector
 * can reach under Almanac carries no bar series and declares a non-bar kind. */
async function expectNoBarCharts(page: Page, tab: string) {
  const inspection = await page.evaluate(inspectPilotCharts);
  expect(inspection.verified, `${tab}: charts inspectable`).toBe(true);
  const charts = inspection.verified ? inspection.charts : [];
  expect(charts.length, `${tab}: charts rendered`).toBeGreaterThan(0);
  for (const chart of charts) {
    for (const series of chart.series) {
      expect(
        series.type,
        `${tab}: ${chart.label ?? "chart"} series kind`,
      ).not.toBe("bar");
    }
  }
  const kinds = await chartKinds(page);
  expect(kinds.length, `${tab}: data-chart-kind hooks`).toBeGreaterThan(0);
  for (const kind of kinds) {
    expect(
      ["area", "ring", "dot"],
      `${tab}: ${kind} is a non-bar kind`,
    ).toContain(kind);
  }
}

test("run, anime and manga tabs expose no bar series under Almanac", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  await expectNoBarCharts(page, "Run");

  for (const tab of ["Anime", "Manga"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(
      page.getByRole("region", { name: `${tab} completions by month` }),
    ).toBeVisible();
    await expectNoBarCharts(page, tab);
  }
});

test("the run tab's monthly chart exposes its exact values in a data table", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
  const monthly = page.getByRole("region", {
    name: "Monthly observations — 2026",
  });
  await expect(monthly).toBeVisible();
  await monthly.getByText("View chart data").click();
  const monthlyTable = monthly.getByRole("table");
  await expect(monthlyTable).toBeVisible();
  await expect(monthlyTable.getByRole("caption")).toHaveText(
    "Monthly distance by month",
  );
  // One row per month: January through December, the chart's own
  // categories, in the chart's order — a screen-reader reader gets every
  // exact value the canvas draws.
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  await expect(monthlyTable.getByRole("row")).toHaveCount(months.length + 1);
  for (const [index, month] of months.entries()) {
    await expect(
      monthlyTable
        .getByRole("row")
        .nth(index + 1)
        .getByRole("rowheader"),
    ).toHaveText(month);
  }
});

test("books tab exposes no bar series under Almanac", async ({ page }) => {
  await installAlmanacBooksFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByRole("region", { name: "Books finished by year" }),
  ).toBeVisible();
  await expectNoBarCharts(page, "Books");
});

test("a below-fold showcase chart draws in only once it scrolls into view", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  // A short viewport keeps the last chart (titles by year) below the fold.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  const yearly = page.getByRole("img", {
    name: "Anime titles filed chart. Exact values are available in the chart data table.",
    exact: true,
  });
  await expect(yearly).toBeVisible();

  // Before the scroll: the chart carries its series data — the first-render
  // paint guard — but its draw-in animation has not started.
  const before = await page.evaluate(inspectPilotCharts);
  expect(before.verified).toBe(true);
  const target = before.verified
    ? before.charts.find(
        (chart) =>
          chart.label ===
          "Anime titles filed chart. Exact values are available in the chart data table.",
      )
    : undefined;
  expect(target, "the below-fold chart is inspectable").toBeTruthy();
  expect(
    target!.animation,
    "the below-fold chart has not animated before scrolling into view",
  ).toBe(false);
  expect(
    target!.series.some((series) =>
      (series.data ?? []).some(
        (point) =>
          point != null &&
          (typeof point === "number"
            ? point > 0
            : typeof point === "object" &&
              (point as { value?: unknown }).value != null),
      ),
    ),
    "the below-fold chart carries its series data before the reveal",
  ).toBe(true);

  await yearly.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => {
      const after = await page.evaluate(inspectPilotCharts);
      return after.verified
        ? after.charts.find(
            (chart) =>
              chart.label ===
              "Anime titles filed chart. Exact values are available in the chart data table.",
          )?.animation
        : undefined;
    }, "the chart draws in after scrolling into view")
    .toBe(true);
});

test("with reduced motion the showcase charts' final state is present at once", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  await expect(
    page.getByRole("region", { name: "Anime completions by month" }),
  ).toBeVisible();

  const inspection = await page.evaluate(inspectPilotCharts);
  expect(inspection.verified).toBe(true);
  const charts = inspection.verified ? inspection.charts : [];
  expect(charts).toHaveLength(4);
  for (const chart of charts) {
    expect(
      chart.animation,
      `${chart.label ?? "chart"} animates under reduced motion`,
    ).toBe(false);
    expect(chart.animationDuration).toBe(0);
    for (const series of chart.series) {
      const painted = (series.data ?? []).some((point) => {
        const value =
          point != null && typeof point === "object" && "value" in point
            ? (point as { value: unknown }).value
            : point;
        return typeof value === "number" && value > 0;
      });
      expect(painted, `${chart.label ?? "chart"} final state at once`).toBe(
        true,
      );
    }
  }
});
