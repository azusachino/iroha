// The public Books tab under the stored Almanac language: a ruled stat row of
// serif figures, the books-finished-by-year trend chart under a small-caps
// ruled label, the per-month completions chart, the year's books as ruled
// rows by month with a portrait cover or a lettered paper block, serif titles
// (CJK wraps instead of overflowing at 390px), the undated group that opens
// and lazy-loads, and rendered contrast in light and dark. Under Grapher
// nothing changes; public-reading.spec.ts keeps covering that default.
// Fixtures and helpers live in almanac-books-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import { measureRenderedContrast } from "./rendered-contrast";
import { installPilotFixtures } from "./pilot-fixtures";
import { statTile, tableRow } from "./almanac-media-fixtures";
import {
  installAlmanacBooksFixtures,
  installAlmanacTrendFixtures,
  storeAlmanac,
} from "./almanac-books-fixtures";

// When E2E_SHOTS_DIR is set, the capture tests write the two Almanac books
// shots there instead of skipping capture; nothing runs without it.
const shotsDir = process.env.E2E_SHOTS_DIR;

async function openBooksTab(page: Page) {
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  return page.getByRole("tabpanel", { name: "Books" });
}

test("books tab under Almanac: stat row, trend chart, month chart, ruled rows, undated group", async ({
  page,
}) => {
  const { requestedYears } = await installAlmanacBooksFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const panel = await openBooksTab(page);

  // The stat row's counts are the ones the trend chart's own table derives:
  // Finished is the year the archive handed the panel, All years is the sum
  // the trend draws.
  const statRow = panel.getByRole("region", { name: "Reading in numbers" });
  await expect(statTile(statRow, "Finished")).toHaveText("4");
  await expect(statTile(statRow, "All years")).toHaveText("6");

  // The trend chart carries its data table: one row per year in the recent
  // window, and the archive's index and list agree on the older years.
  const trend = page.getByRole("region", { name: "Books finished by year" });
  await expect(trend.locator("canvas")).toBeVisible();
  const yearSelect = trend.getByRole("combobox", { name: "Reading year" });
  await expect(yearSelect).toHaveValue("2026");
  await trend.getByText("View chart data").click();
  const trendTable = trend.getByRole("table", {
    name: "Books finished by year",
  });
  await expect(tableRow(trendTable, "2026")).toHaveText("4");
  await expect(tableRow(trendTable, "2024")).toHaveText("1");

  // The per-month completions chart reads the same completions the rows
  // group by: 2026 holds January, March, April and May.
  const monthly = page.getByRole("region", { name: "Completions by month" });
  await expect(monthly.locator("canvas")).toBeVisible();
  await monthly.getByText("View chart data").click();
  const monthlyTable = monthly.getByRole("table", {
    name: "Books finished by month",
  });
  await expect(tableRow(monthlyTable, "01")).toHaveText("1");
  await expect(tableRow(monthlyTable, "03")).toHaveText("1");
  await expect(tableRow(monthlyTable, "04")).toHaveText("1");
  await expect(tableRow(monthlyTable, "05")).toHaveText("1");
  await expect(tableRow(monthlyTable, "02")).toHaveText("0");

  // A year switch asks the archive for that year: 2024 holds one CJK book.
  await yearSelect.selectOption("2024");
  await expect(panel.getByText("克拉拉与太阳")).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "March 2024" }),
  ).toBeVisible();
  await yearSelect.selectOption("2026");

  // The ruled rows: a portrait cover where the fixture has one, the lettered
  // paper block where it has none, serif titles, and the small-caps meta
  // line of authors and finish date. The rows group under month headings.
  const list = panel.getByRole("region", { name: "Finished books" });
  await expect(list.getByText("A Covered Book")).toBeVisible();
  await expect(list.locator(".media-cover img")).toHaveCount(1);
  await expect(list.locator(".media-cover-letter")).toHaveCount(3);
  for (const month of ["May 2026", "April 2026", "March 2026", "January 2026"])
    await expect(list.getByRole("heading", { name: month })).toBeVisible();
  await expect(list.getByText("A. Writer · Finished 2026-05-20")).toBeVisible();
  await expect(list.getByText("作者 · Finished 2026-04-08")).toBeVisible();
  await expect(list.getByText("4 books in 2026")).toBeVisible();

  // The serif title really is the theme's serif, and the meta line really
  // reads small caps: the computed styles, not a class name.
  const serifTitle = list.getByText("A Covered Book");
  await expect(serifTitle).toBeVisible();
  const fontFamily = await serifTitle.evaluate(
    (element) => getComputedStyle(element).fontFamily,
  );
  expect(fontFamily, "the title renders in Lora").toContain("Lora");
  const metaStyle = await list
    .getByText("A. Writer · Finished 2026-05-20")
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return { transform: style.textTransform, spacing: style.letterSpacing };
    });
  expect(metaStyle.transform, "the meta line reads small caps").toBe(
    "uppercase",
  );
  expect(
    parseFloat(metaStyle.spacing),
    "the meta line is letterspaced",
  ).toBeGreaterThan(0);

  // The undated group starts closed (the year holds records) and lazy-loads
  // its own rows when it opens.
  const group = panel.locator("details.undated-group");
  await expect(group.locator("summary")).toHaveText("Date unavailable (2)");
  await expect(group).not.toHaveAttribute("open", "");
  expect(requestedYears).not.toContain("books:undated");
  await group.locator("summary").click();
  await expect(group.getByText("An Undated Book")).toBeVisible();
  await expect(group.getByText("A Book With an Invalid Date")).toBeVisible();
  expect(requestedYears).toContain("books:undated");
});

test("a year switch keeps the panel mounted and the trend chart's window", async ({
  page,
}) => {
  const { requestedYears } = await installAlmanacTrendFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  const panel = page.getByRole("tabpanel", { name: "Books" });
  const trend = page.getByRole("region", { name: "Books finished by year" });
  const yearSelect = trend.getByRole("combobox", { name: "Reading year" });
  await expect(yearSelect).toHaveValue("2025");
  await trend.getByText("View chart data").click();
  const trendTable = trend.getByRole("table", {
    name: "Books finished by year",
  });
  // The recent window covers 2016–2025: 2010 sits outside it.
  await expect(tableRow(trendTable, "2016")).toBeVisible();
  await expect(tableRow(trendTable, "2010")).toHaveCount(0);

  // Move the reader's own window to a decade: the selection follows into the
  // window it chose, so the archive refetches for 2019.
  await trend
    .getByRole("combobox", { name: "Trend range" })
    .selectOption("2010");
  await expect(tableRow(trendTable, "2010")).toBeVisible();
  await expect(tableRow(trendTable, "2020")).toHaveCount(0);

  // A year change refetches quietly: replacing the panel would throw away
  // the decade window the reader chose, so mark the panel and prove it was
  // not replaced.
  await panel.evaluate((element) =>
    element.setAttribute("data-spec-probe", "kept"),
  );
  await yearSelect.selectOption("2016");
  await expect(panel.getByText("Book 2016")).toBeVisible();
  expect(requestedYears).toContain("books:2016");
  await expect(panel).toHaveAttribute("data-spec-probe", "kept");
  await expect(
    trend.getByRole("combobox", { name: "Trend range" }),
  ).toHaveValue("2010");
  await expect(tableRow(trendTable, "2010")).toBeVisible();
  await expect(tableRow(trendTable, "2016")).toBeVisible();
  await expect(tableRow(trendTable, "2020")).toHaveCount(0);
});

test("books tab under Almanac: rendered contrast and concrete chart colours in light and dark", async ({
  page,
}) => {
  await installAlmanacBooksFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    // A reload per mode, like the media spec, so the charts and the contrast
    // both render from the mode's own resolved palette.
    await page.goto(PUBLIC_BASE_URL);
    await page.getByRole("tab", { name: "Books" }).click();
    await expect(
      page
        .getByRole("region", { name: "Books finished by year" })
        .locator("canvas"),
    ).toBeVisible();

    const accent = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim(),
    );
    // The trend chart carries its series data, not an empty option, and its
    // mark resolves to a paintable value: the mode's own accent. The trend
    // is the one of the two "Books finished chart" charts whose categories
    // are years.
    const inspection = await page.evaluate(inspectPilotCharts);
    expect(inspection.verified).toBe(true);
    const trendChart = inspection.charts.find((chart) =>
      (chart.xAxis ?? []).some((axis) =>
        (axis.data ?? []).some(
          (value) => typeof value === "string" && /^20\d\d$/.test(value),
        ),
      ),
    );
    expect(trendChart, "the yearly trend chart rendered").toBeTruthy();
    for (const series of trendChart!.series) {
      expect(series.color).toMatch(/^(#|rgb|rgba|hsl|oklch|color)/);
      expect(series.color, mode).toBe(accent);
      const counts = (series.data ?? []).map((point: unknown) =>
        typeof point === "number"
          ? point
          : typeof point === "object" && point !== null
            ? (point as { value?: unknown }).value
            : null,
      );
      expect(
        counts.filter((value) => typeof value === "number" && value > 0).length,
      ).toBeGreaterThan(0);
    }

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

    if (mode === "light" && shotsDir) {
      mkdirSync(shotsDir, { recursive: true });
      await page.screenshot({
        path: `${shotsDir}/books-1280-light.png`,
        fullPage: true,
      });
    }
  }
});

test("books tab under Almanac at 390px dark: CJK title wraps, nothing overflows", async ({
  page,
}) => {
  await installAlmanacBooksFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const panel = await openBooksTab(page);

  const list = panel.getByRole("region", { name: "Finished books" });
  await expect(list.getByText("A Covered Book")).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // The long CJK title wraps inside its row: its box stays within the
  // viewport and no wider than the column the row leaves beside the cover —
  // a title that did not wrap would blow both.
  const cjkTitle = list.getByText(
    "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
  );
  await expect(cjkTitle).toBeVisible();
  const box = await cjkTitle.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // One unwrapped line of this title would be far wider than the column;
    // a wrapped one cannot exceed the row's text width.
    expect(box.width).toBeLessThan(300);
  }

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/books-390-dark.png`,
      fullPage: true,
    });
  }
});

test("books tab under Almanac handles an empty book list", async ({ page }) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(page.getByText("No reading records yet.")).toBeVisible();
});

test("books tab under Almanac quiets itself when the part is unavailable", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({ status: 503, json: { error: "synthetic failure" } }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByText("Reading list is temporarily unavailable."),
  ).toBeVisible();
});
