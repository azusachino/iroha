// The public media tabs under the stored Almanac language: a ruled stat row of
// serif figures whose counts the charts' own tables confirm, the four charts
// Grapher's panel shows set in Almanac's tokens with ruled small-caps labels,
// the title list as ruled rows with a portrait cover or a lettered paper
// block, CJK titles that wrap instead of overflowing at 390px, the undated
// group that opens and lazy-loads, empty-year notes, rendered contrast in
// light and dark, and chart marks that resolve to concrete colours in both
// modes. Under Grapher nothing changes; public-media.spec.ts and
// public-media-charts.spec.ts keep covering that default.
// Fixtures and helpers live in almanac-media-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import { measureRenderedContrast } from "./rendered-contrast";
import {
  expectChartsRendered,
  installAlmanacMediaFixtures,
  statTile,
  storeAlmanac,
  tableRow,
} from "./almanac-media-fixtures";

// When E2E_SHOTS_DIR is set, the capture tests write the two Almanac media
// shots there instead of skipping capture; nothing runs without it.
const shotsDir = process.env.E2E_SHOTS_DIR;

test("anime tab under Almanac: stat row, four charts, ruled list, undated group, empty year", async ({
  page,
}) => {
  const { requestedYears } = await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  const panel = page.getByRole("tabpanel", { name: "Anime" });

  // The stat row's counts are the ones the charts' own tables derive: Titles
  // equals the formats table's sum, All years equals the titles-by-year
  // table's sum, and Finished/In progress read the same entries the charts
  // aggregate.
  const statRow = panel.getByRole("region", { name: "Anime in numbers" });
  await expect(statTile(statRow, "Titles")).toHaveText("3");
  await expect(statTile(statRow, "Finished")).toHaveText("2");
  await expect(statTile(statRow, "In progress")).toHaveText("1");
  await expect(statTile(statRow, "All years")).toHaveText("4");

  await expectChartsRendered(page, "Anime");

  const monthly = page.getByRole("region", {
    name: "Anime completions by month",
  });
  await monthly.getByText("View chart data").click();
  const monthlyTable = monthly.getByRole("table");
  await expect(monthlyTable).toBeVisible();
  await expect(monthlyTable.getByRole("caption")).toHaveText(
    "Anime completions by month",
  );
  await expect(tableRow(monthlyTable, "03")).toHaveText("1");
  await expect(tableRow(monthlyTable, "05")).toHaveText("1");

  const scores = page.getByRole("region", { name: "Anime score distribution" });
  await scores.getByText("View chart data").click();
  const scoreTable = scores.getByRole("table");
  await expect(tableRow(scoreTable, "1–2")).toHaveText("1");
  await expect(tableRow(scoreTable, "4–5")).toHaveText("1");
  await expect(scores.getByText("1 title has no score.")).toBeVisible();
  // Anime publishes the "all" bucket, so the scope toggle exists.
  await expect(
    scores.getByRole("combobox", { name: "Score chart scope" }),
  ).toBeVisible();
  // The Scores label and its Scope control share one header row: their
  // bounding boxes overlap vertically at 1280px. A heading whose flex rule
  // never applies stacks the control under the label instead.
  const scoresHeading = scores.getByRole("heading", { name: "Scores" });
  await expect(scoresHeading).toBeVisible();
  const headingBox = await scoresHeading.boundingBox();
  const scopeBox = await scores
    .getByRole("combobox", { name: "Score chart scope" })
    .boundingBox();
  expect(headingBox).not.toBeNull();
  expect(scopeBox).not.toBeNull();
  if (headingBox && scopeBox) {
    const overlap =
      Math.min(headingBox.y + headingBox.height, scopeBox.y + scopeBox.height) -
      Math.max(headingBox.y, scopeBox.y);
    expect(overlap, "heading and Scope control share a row").toBeGreaterThan(0);
  }

  const formats = page.getByRole("region", { name: "Anime formats" });
  await formats.getByText("View chart data").click();
  const formatTable = formats.getByRole("table");
  await expect(tableRow(formatTable, "Anime")).toHaveText("2");
  await expect(tableRow(formatTable, "Movie")).toHaveText("1");

  const yearly = page.getByRole("region", { name: "Anime titles by year" });
  await yearly.getByText("View chart data").click();
  const yearlyTable = yearly.getByRole("table");
  await expect(tableRow(yearlyTable, "2025")).toHaveText("1");
  await expect(tableRow(yearlyTable, "2026")).toHaveText("3");

  // The ruled list: covers where the fixture has one, the lettered paper
  // block where it has none, serif titles with their language, and the
  // period headings the date rule files rows under.
  const list = panel.getByRole("region", { name: "Anime list" });
  await expect(list.getByText("Frieren: Beyond Journey's End")).toBeVisible();
  await expect(list.locator("img")).toHaveCount(2);
  const letterBlock = list.locator(".media-cover-letter");
  await expect(letterBlock).toHaveCount(1);
  // The coverless CJK row's letter is its own first grapheme.
  await expect(letterBlock).toHaveText("相");
  const cjkTitle = list.getByText(
    "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
  );
  await expect(cjkTitle).toBeVisible();
  await expect(cjkTitle).toHaveAttribute("lang", "zh");
  await expect(list.getByRole("heading", { name: "March 2026" })).toBeVisible();
  await expect(list.getByText("Movie · Completed · 1/1")).toBeVisible();
  await expect(list.getByText("Finished 2026-03-04")).toBeVisible();
  await expect(
    list.getByRole("progressbar", { name: "1/12 episodes" }),
  ).toHaveCount(1);

  // The undated group starts closed (the year holds records) and lazy-loads
  // its own rows when it opens.
  const group = panel.locator("details.undated-group");
  await expect(group.locator("summary")).toHaveText("Date unavailable (1)");
  await expect(group).not.toHaveAttribute("open", "");
  expect(requestedYears).not.toContain("anime:undated");
  await group.locator("summary").click();
  await expect(
    group
      .getByRole("region", { name: "Anime list, date unavailable" })
      .getByText("A Show With No Date"),
  ).toBeVisible();
  expect(requestedYears).toContain("anime:undated");

  // An empty year shows notes, never blanks; the stat row stays honest with
  // zeros while the archive's all-years total keeps its index count.
  await page
    .getByRole("group", { name: "Archive year" })
    .getByRole("button", {
      name: "2025",
    })
    .click();
  await expect(
    page.getByText("No anime records for 2025 to chart."),
  ).toHaveCount(3);
  await expect(statTile(statRow, "Titles")).toHaveText("0");
  await expect(statTile(statRow, "All years")).toHaveText("4");
  await expect(panel.getByText("No anime records in 2025.")).toBeVisible();
});

test("manga tab under Almanac: the same composition on the second family", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Manga" }).click();
  const panel = page.getByRole("tabpanel", { name: "Manga" });

  const statRow = panel.getByRole("region", { name: "Manga in numbers" });
  await expect(statTile(statRow, "Titles")).toHaveText("2");
  await expect(statTile(statRow, "Finished")).toHaveText("1");
  await expect(statTile(statRow, "In progress")).toHaveText("1");
  await expect(statTile(statRow, "All years")).toHaveText("3");

  await expectChartsRendered(page, "Manga");
  const formats = page.getByRole("region", { name: "Manga formats" });
  await formats.getByText("View chart data").click();
  await expect(tableRow(formats.getByRole("table"), "Manga")).toHaveText("1");
  await expect(tableRow(formats.getByRole("table"), "Light novel")).toHaveText(
    "1",
  );

  const list = panel.getByRole("region", { name: "Manga list" });
  await expect(list.locator("img")).toHaveCount(1);
  await expect(list.locator(".media-cover-letter")).toHaveCount(1);
  // The manga fixture has no CJK original, so the letter is the Latin title's.
  await expect(list.locator(".media-cover-letter")).toHaveText("A");
  await expect(list.getByText("克拉拉与太阳")).toHaveAttribute("lang", "zh");
  await expect(
    list.getByText("Manga · In progress · 3 volumes read"),
  ).toBeVisible();
});

test("anime tab under Almanac: rendered contrast and concrete chart colours in light and dark", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    // A reload per mode, like public-media-charts.spec.ts, so the charts and
    // the contrast both render from the mode's own resolved palette.
    await page.goto(PUBLIC_BASE_URL);
    await page.getByRole("tab", { name: "Anime" }).click();
    await expectChartsRendered(page, "Anime");

    const accent = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim(),
    );
    // A resolved mark is a paintable value, never an unresolved var() or an
    // absent colour. Ordinal charts (area, dot row) read the mode's own
    // accent; the formats ring is nominal, so its slices carry the shared
    // nominal palette's hues — every one a resolved paint value, never a
    // fallback. The chart carries its series data, not an empty option: each
    // datum maps to an object with a `value` field, so read it.
    const inspection = await page.evaluate(inspectPilotCharts);
    expect(inspection.verified).toBe(true);
    expect(inspection.charts).toHaveLength(4);
    for (const chart of inspection.charts) {
      // The ring draws no axes; the area and dot-row charts do.
      const isRing = (chart.xAxis ?? []).length === 0;
      for (const series of chart.series) {
        const marks = isRing ? (series.colors ?? []) : [series.color];
        for (const color of marks) {
          expect(color).toMatch(/^(#|rgb|rgba|hsl|oklch|color)/);
          if (!isRing) expect(color, mode).toBe(accent);
        }
        if (isRing) {
          expect(series.color, `ring series mark in ${mode}`).toMatch(
            /^(#|rgb|rgba|hsl|oklch|color)/,
          );
        }
        // The chart carries its series data, not an empty option.
        const counts = (series.data ?? []).map((point: unknown) =>
          typeof point === "number"
            ? point
            : typeof point === "object" && point !== null
              ? (point as { value?: unknown }).value
              : null,
        );
        expect(
          counts.filter((value) => typeof value === "number" && value > 0)
            .length,
        ).toBeGreaterThan(0);
      }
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
        path: `${shotsDir}/anime-1280-light.png`,
        fullPage: true,
      });
      // The manga tab shares this spec's fixtures, so its shot comes off
      // this same capture pass rather than a third contrast test.
      await page.getByRole("tab", { name: "Manga" }).click();
      await expectChartsRendered(page, "Manga");
      await page.screenshot({
        path: `${shotsDir}/manga-1280-light.png`,
        fullPage: true,
      });
    }
  }
});

test("anime tab under Almanac at 390px dark: CJK titles wrap, nothing overflows", async ({
  page,
}) => {
  await installAlmanacMediaFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();

  const list = page.getByRole("region", { name: "Anime list" });
  await expect(list.getByText("Frieren: Beyond Journey's End")).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // The long CJK original title wraps inside its row: its box stays within
  // the viewport and no wider than the column the row leaves beside the
  // cover — a title that did not wrap would blow both.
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
      path: `${shotsDir}/anime-390-dark.png`,
      fullPage: true,
    });
    // The manga tab's phone shot rides the same pass: same fixtures, same
    // viewport, its own charts and list.
    await page.getByRole("tab", { name: "Manga" }).click();
    await expectChartsRendered(page, "Manga");
    await page.screenshot({
      path: `${shotsDir}/manga-390-dark.png`,
      fullPage: true,
    });
  }
});
