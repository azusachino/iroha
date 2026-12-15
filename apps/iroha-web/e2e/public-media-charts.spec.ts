import { expect, test, type Page, type Route } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import type { PublicMediaEntry } from "@iroha/shared/domain/public-media";
import { useDesignLanguage } from "./design-language";

// This spec pins Grapher's public markup, which is no longer the default on
// the archive: store Grapher before every load (ADR 0014).
test.beforeEach(async ({ page }) => {
  await useDesignLanguage(page, "grapher");
});

// The four showcase media charts (slice 28): completions by month, scores,
// formats and year-over-year totals, on every media tab, in both color
// schemes and at desktop and mobile widths. Everything below runs on
// synthetic fixtures; no real server is touched.

const anime: PublicMediaEntry[] = [
  {
    id: "ani-1",
    title: "Frieren Season 2",
    format: "anime_season",
    status: "completed",
    progress_units: 28,
    progress_total: 28,
    date: "2026-03-04",
    date_basis: "completed",
    date_precision: "day",
  },
  {
    id: "ani-2",
    title: "A Spring Movie",
    format: "movie",
    status: "completed",
    progress_units: 1,
    progress_total: 1,
    // A month date carries a representative first day; the bars place it in
    // May, never on the day it did not state.
    date: "2026-05-01",
    date_basis: "completed",
    date_precision: "month",
  },
  {
    id: "ani-3",
    title: "Frieren Season 3",
    format: "anime_season",
    status: "completed",
    progress_units: 12,
    progress_total: 12,
    date: "2026-06-15",
    date_basis: "completed",
    date_precision: "month",
  },
  {
    id: "ani-4",
    title: "A Year-Dated OVA",
    format: "ova",
    status: "completed",
    progress_units: 1,
    progress_total: 1,
    // Real, but the bars cannot place it: it is the chart's note instead.
    date: "2026-01-01",
    date_basis: "completed",
    date_precision: "year",
  },
  {
    id: "ani-5",
    title: "A Film In Progress",
    format: "movie",
    status: "in_progress",
    progress_units: 12,
    progress_total: 24,
    date: "2026-02-10",
    date_basis: "started",
    date_precision: "day",
  },
];

const manga: PublicMediaEntry[] = [
  {
    id: "man-1",
    title: "A Manga",
    format: "manga",
    status: "completed",
    progress_units: 4,
    progress_total: null,
    date: "2026-02-10",
    date_basis: "completed",
    date_precision: "day",
  },
  {
    id: "man-2",
    title: "A Light Novel",
    format: "light_novel",
    status: "completed",
    progress_units: 6,
    progress_total: 6,
    date: "2026-04-05",
    date_basis: "completed",
    date_precision: "day",
  },
  {
    id: "man-3",
    title: "Another Manga",
    format: "manga",
    status: "completed",
    progress_units: 2,
    progress_total: null,
    date: "2026-07-01",
    date_basis: "completed",
    date_precision: "month",
  },
];

const games: PublicMediaEntry[] = [
  {
    id: "gam-1",
    title: "A Finished Game",
    format: "game",
    status: "completed",
    progress_units: null,
    progress_total: null,
    date: "2026-01-20",
    date_basis: "completed",
    date_precision: "day",
  },
  {
    id: "gam-2",
    title: "A Current Game",
    format: "game",
    status: "in_progress",
    progress_units: 3,
    progress_total: null,
    date: "2026-06-01",
    date_basis: "started",
    date_precision: "day",
  },
  {
    id: "gam-3",
    title: "A Visual Novel",
    format: "visual_novel",
    status: "completed",
    progress_units: null,
    progress_total: null,
    date: "2026-09-30",
    date_basis: "completed",
    date_precision: "day",
  },
];

const parts: Record<string, PublicMediaEntry[]> = { anime, manga, games };

const meta = {
  generated_at: "2026-08-14T12:00:00Z",
  years: [
    {
      year: 2026,
      activities: 2,
      books: 1,
      anime: 5,
      games: 3,
      manga: 3,
    },
    {
      year: 2025,
      activities: 1,
      books: 2,
      anime: 2,
      games: 1,
      manga: 1,
    },
  ],
  undated: { books: 0, anime: 0, games: 0, manga: 0 },
  score_buckets: {
    anime: {
      "2026": [0, 1, 0, 0, 2, 0, 0, 0, 0, 1],
      all: [0, 2, 0, 0, 2, 0, 0, 0, 0, 3],
    },
    manga: { "2026": [1, 0, 0, 0, 0, 0, 0, 0, 0, 1] },
    games: { "2026": [0, 0, 0, 0, 0, 0, 0, 0, 1, 0] },
  },
  score_unrated: {
    anime: { "2026": 2, all: 4 },
    manga: { "2026": 1 },
    games: { "2026": 2 },
  },
} as const;

/** Route the three media parts and the meta index with this spec's fixtures. */
async function installMediaChartsFixtures(page: Page) {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/meta*", (route) =>
    route.fulfill({ json: meta }),
  );
  for (const family of ["anime", "manga", "games"]) {
    await page.route(`**/public/v1/${family}*`, (route: Route) => {
      const year = new URL(route.request().url()).searchParams.get("year");
      // An empty year's part holds nothing, though the index still offers it.
      return route.fulfill({ json: year === "2025" ? [] : parts[family] });
    });
  }
}

const chartRegions = (label: string) => [
  { name: `${label} completions by month` },
  { name: `${label} score distribution` },
  { name: `${label} formats` },
  { name: `${label} titles by year` },
];

// Per-tab expected chart-data table values, each a row name and its cell.
const expectedRows: Record<
  string,
  {
    monthly: [string, string][];
    scores: [string, string][];
    formats: [string, string][];
    yearly: [string, string][];
  }
> = {
  Anime: {
    // March day completion, May and June month completions, nothing in
    // January: the year-precision completion lives in the note, not a bar.
    monthly: [
      ["01", "0"],
      ["03", "1"],
      ["05", "1"],
      ["06", "1"],
    ],
    scores: [
      ["1–2", "1"],
      ["4–5", "2"],
      ["9–10", "1"],
    ],
    formats: [
      ["Anime", "2"],
      ["Movie", "2"],
      ["OVA", "1"],
    ],
    yearly: [
      ["2025", "2"],
      ["2026", "5"],
    ],
  },
  Manga: {
    monthly: [
      ["02", "1"],
      ["04", "1"],
      ["07", "1"],
    ],
    scores: [
      ["0–1", "1"],
      ["9–10", "1"],
    ],
    formats: [
      ["Manga", "2"],
      ["Light novel", "1"],
    ],
    yearly: [
      ["2025", "1"],
      ["2026", "3"],
    ],
  },
  Games: {
    monthly: [
      ["01", "1"],
      ["09", "1"],
    ],
    scores: [["8–9", "1"]],
    formats: [
      ["Game", "2"],
      ["visual novel", "1"],
    ],
    yearly: [
      ["2025", "1"],
      ["2026", "3"],
    ],
  },
};

/** A chart-data table cell: the row whose header is `name`, its first value. */
function tableRow(table: ReturnType<Page["getByRole"]>, name: string) {
  return table.getByRole("row", { name }).getByRole("cell");
}

/** BarChart composes each table's caption (and accessible name) as "<series>
 * by <category lowercase>", so a series name that already contains the
 * category doubles it in what ships on the public showcase. The four
 * captions must read naturally. */
async function expectCaption(
  table: ReturnType<Page["getByRole"]>,
  caption: string,
) {
  await expect(table.getByRole("caption")).toHaveText(caption);
}

/** At phone width no chart-data table may clip its value column: every cell
 * sits inside its own scroll container, and that container inside the
 * viewport. A clipped cell is one a reader cannot see without discovering a
 * scrollbar the design never hints at. */
async function expectChartTablesContained(page: Page) {
  const problems = await page.evaluate(() => {
    const problems: string[] = [];
    const viewport = document.documentElement.clientWidth;
    for (const table of document.querySelectorAll<HTMLTableElement>(
      "details[open].chart-data table",
    )) {
      const wrap = table.closest<HTMLElement>(".table-wrap");
      if (!wrap) {
        problems.push(
          `table without a scroll container: ${table.caption?.textContent ?? "?"}`,
        );
        continue;
      }
      const wrapBox = wrap.getBoundingClientRect();
      if (wrapBox.left < -1 || wrapBox.right > viewport + 1) {
        problems.push(
          `scroll container outside the viewport: ${table.caption?.textContent ?? "?"}`,
        );
      }
      for (const cell of table.querySelectorAll<HTMLElement>("th, td")) {
        const box = cell.getBoundingClientRect();
        if (box.left < wrapBox.left - 1 || box.right > wrapBox.right + 1) {
          problems.push(
            `cell outside its scroll container: ${cell.textContent?.trim()}`,
          );
        }
      }
    }
    return problems;
  });
  expect(problems).toEqual([]);
}

/** The four charts drew a canvas and carry their data tables. */
async function expectChartsRendered(page: Page, label: string) {
  for (const { name } of chartRegions(label)) {
    const region = page.getByRole("region", { name });
    await expect(region).toBeVisible();
    // A rendered chart is a painted canvas, not an empty card.
    await expect(region.locator("canvas")).toBeVisible();
  }
}

for (const [tab, label] of [
  ["Anime", "Anime"],
  ["Manga", "Manga"],
  ["Games", "Games"],
] as const) {
  test(`${tab} tab: four charts with data, light and dark, desktop and mobile`, async ({
    page,
  }, info) => {
    await installMediaChartsFixtures(page);
    for (const mode of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ colorScheme: mode });
      await page.goto(PUBLIC_BASE_URL);
      await page.getByRole("tab", { name: tab }).click();

      await expectChartsRendered(page, label);
      // Only Anime's fixtures hold a year-precision completion, so only its
      // monthly note counts what the bars cannot place.
      if (tab === "Anime") {
        await expect(
          page
            .getByRole("region", { name: `${label} completions by month` })
            .getByText("dated by year only"),
        ).toBeVisible();
      }
      // The unrated count is text beside the bars, not a missing bar.
      await expect(
        page
          .getByRole("region", { name: `${label} score distribution` })
          .getByText(/no score/),
      ).toBeVisible();

      // The data tables carry the derived values.
      const expected = expectedRows[tab];
      const monthly = page.getByRole("region", {
        name: `${label} completions by month`,
      });
      await monthly.getByText("View chart data").click();
      const monthlyTable = monthly.getByRole("table");
      await expect(monthlyTable).toBeVisible();
      await expectCaption(monthlyTable, `${label} completions by month`);
      for (const [row, value] of expected.monthly) {
        await expect(tableRow(monthlyTable, row)).toHaveText(value);
      }

      const scores = page.getByRole("region", {
        name: `${label} score distribution`,
      });
      await scores.getByText("View chart data").click();
      const scoreTable = scores.getByRole("table");
      await expectCaption(scoreTable, `${label} titles by score`);
      for (const [row, value] of expected.scores) {
        await expect(tableRow(scoreTable, row)).toHaveText(value);
      }

      const formats = page.getByRole("region", { name: `${label} formats` });
      await formats.getByText("View chart data").click();
      const formatTable = formats.getByRole("table");
      await expectCaption(formatTable, `${label} titles by format`);
      for (const [row, value] of expected.formats) {
        await expect(tableRow(formatTable, row)).toHaveText(value);
      }

      const yearly = page.getByRole("region", {
        name: `${label} titles by year`,
      });
      await yearly.getByText("View chart data").click();
      const yearlyTable = yearly.getByRole("table");
      await expectCaption(yearlyTable, `${label} titles filed by year`);
      for (const [row, value] of expected.yearly) {
        await expect(tableRow(yearlyTable, row)).toHaveText(value);
      }

      await page.screenshot({
        path: info.outputPath(`${tab}-${mode}-1280.png`),
        fullPage: true,
      });

      // At phone width everything still fits: no horizontal overflow, and
      // no chart-data table clipping its value column.
      await page.setViewportSize({ width: 390, height: 844 });
      await expectChartsRendered(page, label);
      await expectChartTablesContained(page);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: info.outputPath(`${tab}-${mode}-390.png`),
        fullPage: true,
      });
    }
  });
}

test("the score chart offers all years only when the meta publishes them", async ({
  page,
}, info) => {
  await installMediaChartsFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  const scores = page.getByRole("region", { name: "Anime score distribution" });
  // Anime publishes both the year and the "all" bucket, so the toggle exists.
  await expect(
    scores.getByRole("combobox", { name: "Score chart scope" }),
  ).toBeVisible();
  await scores.getByText("View chart data").click();
  const scoreTable = scores.getByRole("table");
  await expect(tableRow(scoreTable, "1–2")).toHaveText("1");
  await scores
    .getByRole("combobox", { name: "Score chart scope" })
    .selectOption("all");
  await expect(tableRow(scoreTable, "1–2")).toHaveText("2");
  await page.screenshot({
    path: info.outputPath("anime-scores-all-years.png"),
    fullPage: true,
  });

  // Manga publishes only its year bucket, so no toggle is offered: selecting
  // it would be a dead control.
  await page.getByRole("tab", { name: "Manga" }).click();
  await expect(
    page
      .getByRole("region", { name: "Manga score distribution" })
      .getByRole("combobox", { name: "Score chart scope" }),
  ).toHaveCount(0);
});

test("an empty year shows notes, never blank chart cards", async ({
  page,
}, info) => {
  await installMediaChartsFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByLabel("Archive year").selectOption("2025");
  await page.getByRole("tab", { name: "Anime" }).click();

  await expect(
    page.getByText("No anime records for 2025 to chart."),
  ).toHaveCount(3);
  // The year-over-year totals do not depend on the selected year's part.
  const yearly = page.getByRole("region", { name: "Anime titles by year" });
  await expect(yearly.locator("canvas")).toBeVisible();
  await yearly.getByText("View chart data").click();
  await expect(tableRow(yearly.getByRole("table"), "2025")).toHaveText("2");
  // The score chart has no entries to aggregate, so it also notes it.
  await expect(
    page
      .getByRole("region", { name: "Anime score distribution" })
      .getByText("No anime records for 2025 to chart."),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("anime-empty-year.png"),
    fullPage: true,
  });
});
