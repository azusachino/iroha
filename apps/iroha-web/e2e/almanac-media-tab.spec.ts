// The public media tabs under the stored Almanac language: a ruled stat row of
// serif figures whose counts the charts' own tables confirm, the four charts
// Grapher's panel shows set in Almanac's tokens with ruled small-caps labels,
// the title list as ruled rows with a portrait cover or a lettered paper
// block, CJK titles that wrap instead of overflowing at 390px, the undated
// group that opens and lazy-loads, empty-year notes, rendered contrast in
// light and dark, and chart marks that resolve to concrete colours in both
// modes. Under Grapher nothing changes; public-media.spec.ts and
// public-media-charts.spec.ts keep covering that default.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import type { PublicMediaEntry } from "@iroha/shared/domain/public-media";
import { installPilotFixtures } from "./pilot-fixtures";
import { inspectPilotCharts } from "./pilot-charts";
import { measureRenderedContrast } from "./rendered-contrast";

// When E2E_SHOTS_DIR is set, the capture tests write the two Almanac media
// shots there instead of the default review directory.
const shotsDir =
  process.env.E2E_SHOTS_DIR ??
  "/home/haru/Projects/project-github/harus-workstation/.tmp/iroha-improve/shots-almanac-52";
mkdirSync(shotsDir, { recursive: true });

function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

const coverPath = (id: string) => `/public/v1/media/${id}/cover?v=1`;

// One CJK title, coverless, with a long original title: it must wrap inside
// its row at 390px, and its lettered paper block carries its first grapheme.
const anime: PublicMediaEntry[] = [
  {
    id: "am-1",
    title: "Frieren: Beyond Journey's End",
    format: "anime_season",
    status: "completed",
    progress_units: 28,
    progress_total: 28,
    date: "2026-03-04",
    date_basis: "completed",
    date_precision: "day",
    cover_url: coverPath("am-1"),
  },
  {
    id: "am-2",
    title: "相反的你和我",
    original_title:
      "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
    original_language: "zh",
    format: "anime_season",
    status: "in_progress",
    progress_units: 1,
    progress_total: 12,
    date: "2026-06-15",
    date_basis: "started",
    date_precision: "day",
  },
  {
    id: "am-3",
    title: "Dune",
    format: "movie",
    status: "completed",
    progress_units: 1,
    progress_total: 1,
    // A month date carries a representative first day; the bars place it in
    // May, never on the day it did not state.
    date: "2026-05-01",
    date_basis: "completed",
    date_precision: "month",
    cover_url: coverPath("am-3"),
  },
];

const undatedAnime: PublicMediaEntry[] = [
  {
    id: "am-undated",
    title: "A Show With No Date",
    format: "ova",
    status: "completed",
    progress_units: 1,
    progress_total: 1,
  },
];

const manga: PublicMediaEntry[] = [
  {
    id: "mm-1",
    title: "Klara and the Sun",
    original_title: "克拉拉与太阳",
    original_language: "zh",
    format: "manga",
    status: "in_progress",
    progress_units: 3,
    progress_total: null,
    date: "2026-02-10",
    date_basis: "started",
    date_precision: "day",
    cover_url: coverPath("mm-1"),
  },
  {
    id: "mm-2",
    title: "A Light Novel",
    format: "light_novel",
    status: "completed",
    progress_units: 6,
    progress_total: 6,
    date: "2026-04-05",
    date_basis: "completed",
    date_precision: "day",
  },
];

const parts: Record<string, PublicMediaEntry[]> = { anime, manga };

const meta = {
  generated_at: "2026-08-14T12:00:00Z",
  years: [
    { year: 2026, activities: 2, books: 1, anime: 3, games: 2, manga: 2 },
    { year: 2025, activities: 1, books: 2, anime: 1, games: 0, manga: 1 },
  ],
  undated: { books: 0, anime: 1, games: 0, manga: 0 },
  score_buckets: {
    anime: {
      "2026": [0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      all: [0, 1, 0, 0, 2, 0, 0, 0, 0, 0],
    },
    manga: { "2026": [0, 0, 0, 0, 0, 1, 0, 0, 0, 0] },
  },
  score_unrated: {
    anime: { "2026": 1, all: 2 },
    manga: { "2026": 1 },
  },
} as const;

/** Route the media parts, the meta index and the covers with this spec's
 * fixtures; `installPilotFixtures` answers the run/books surface it owns. */
async function installAlmanacMediaFixtures(page: Page) {
  await installPilotFixtures(page, "public");
  const requestedYears: string[] = [];
  await page.route("**/public/v1/meta*", (route: Route) =>
    route.fulfill({ json: meta }),
  );
  for (const family of ["anime", "manga"]) {
    await page.route(`**/public/v1/${family}*`, (route: Route) => {
      const year = new URL(route.request().url()).searchParams.get("year");
      requestedYears.push(`${family}:${year}`);
      const rows =
        year === "undated"
          ? undatedAnime
          : year === "2025"
            ? []
            : (parts[family] ?? []);
      return route.fulfill({ json: rows });
    });
  }
  // Any family the spec does not route answers empty, so the archive never
  // waits on the real server.
  await page.route("**/public/v1/games*", (route: Route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/public/v1/media/**", (route: Route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='80'><rect width='60' height='80' fill='#7c6f5f'/></svg>",
    }),
  );
  return { requestedYears };
}

const chartRegions = (label: string) => [
  { name: `${label} completions by month` },
  { name: `${label} score distribution` },
  { name: `${label} formats` },
  { name: `${label} titles by year` },
];

/** A chart-data table cell: the row whose header is `name`, its first value. */
function tableRow(table: ReturnType<Page["getByRole"]>, name: string) {
  return table.getByRole("row", { name }).getByRole("cell");
}

/** The four charts drew a canvas and carry their data tables. */
async function expectChartsRendered(page: Page, label: string) {
  for (const { name } of chartRegions(label)) {
    const region = page.getByRole("region", { name });
    await expect(region).toBeVisible();
    await expect(region.locator("canvas")).toBeVisible();
  }
}

/** The stat row's tile for one key, read off its serif figure. */
function statTile(statRow: ReturnType<Page["getByRole"]>, label: string) {
  return statRow
    .locator("p.stat")
    .filter({ hasText: label })
    .locator(".stat-value");
}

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
}, info) => {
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
    // absent colour, and it is the mode's own accent.
    const inspection = await page.evaluate(inspectPilotCharts);
    expect(inspection.verified).toBe(true);
    expect(inspection.charts).toHaveLength(4);
    for (const chart of inspection.charts) {
      for (const series of chart.series) {
        expect(series.color).toMatch(/^(#|rgb|rgba|hsl|oklch|color)/);
        expect(series.color, mode).toBe(accent);
        // The chart carries its series data, not an empty option. BarChart
        // maps each value to an object with a `value` field, so read it.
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

    if (mode === "light") {
      await page.screenshot({
        path: `${shotsDir}/anime-1280-light.png`,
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

  await page.screenshot({
    path: `${shotsDir}/anime-390-dark.png`,
    fullPage: true,
  });
});
