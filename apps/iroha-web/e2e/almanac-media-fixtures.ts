// Fixtures and helpers for almanac-media-tab.spec.ts: the three-family media
// archive the public media tabs render under the stored Almanac language, the
// meta index the stat row and charts read, the route installer that answers
// every family (and the covers) the page asks for, and the locators the spec
// reads its stat row, chart tables and list rows through. The capture tests'
// screenshot directory is the spec's own concern; nothing here touches it.
import { expect, type Page, type Route } from "@playwright/test";
import type { PublicMediaEntry } from "@iroha/shared/domain/public-media";
import { installPilotFixtures } from "./pilot-fixtures";

export function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

export const coverPath = (id: string) => `/public/v1/media/${id}/cover?v=1`;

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
export async function installAlmanacMediaFixtures(page: Page) {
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

export const chartRegions = (label: string) => [
  { name: `${label} completions by month` },
  { name: `${label} score distribution` },
  { name: `${label} formats` },
  { name: `${label} titles by year` },
];

/** A chart-data table cell: the row whose header is `name`, its first value. */
export function tableRow(table: ReturnType<Page["getByRole"]>, name: string) {
  return table.getByRole("row", { name }).getByRole("cell");
}

/** The four charts drew a canvas and carry their data tables. */
export async function expectChartsRendered(page: Page, label: string) {
  for (const { name } of chartRegions(label)) {
    const region = page.getByRole("region", { name });
    await expect(region).toBeVisible();
    await expect(region.locator("canvas")).toBeVisible();
  }
}

/** The stat row's tile for one key, read off its serif figure. */
export function statTile(
  statRow: ReturnType<Page["getByRole"]>,
  label: string,
) {
  return statRow
    .locator("p.stat")
    .filter({ hasText: label })
    .locator(".stat-value");
}
