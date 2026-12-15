// Fixtures and helpers for almanac-books-tab.spec.ts: the reading archive the
// public Books tab renders under the stored Almanac language — the book list
// the books part serves per year (and its undated rows), the cover route, and
// the trend installers that give the chart a decade or more of years. The
// stored-language helper is the media spec's: one archive, one stored choice.
import type { Page, Route } from "@playwright/test";
import type { PublicBook } from "@iroha/shared/domain/public-book";
import { installPilotFixtures } from "./pilot-fixtures";
import { storeAlmanac } from "./almanac-media-fixtures";

export { storeAlmanac };

export const coverPath = (id: string) => `/public/v1/media/${id}/cover?v=1`;

// One book with a cover: its portrait img is the row's cover, and the rest
// stand in with the lettered paper block.
const coveredBook: PublicBook = {
  id: "bk-covered",
  title: "A Covered Book",
  authors: ["A. Writer"],
  status: "completed",
  finished_at: "2026-05-20T00:00:00Z",
  cover_url: coverPath("bk-covered"),
};

// One long CJK title: it must wrap inside its row at 390px.
const cjkBook: PublicBook = {
  id: "bk-cjk",
  title: "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
  authors: ["作者"],
  status: "completed",
  finished_at: "2026-04-08T00:00:00Z",
};

const klara: PublicBook = {
  id: "media-synthetic-klara",
  title: "克拉拉与太阳",
  authors: ["石黑一雄"],
  status: "completed",
  finished_at: "2024-03-04T00:30:00Z",
};

const winter: PublicBook = {
  id: "media-synthetic-one",
  title: "A Winter Book",
  authors: ["Synthetic Author"],
  status: "completed",
  finished_at: "2026-01-10T00:00:00Z",
};

const spring: PublicBook = {
  id: "media-synthetic-two",
  title: "A Spring Book",
  authors: [],
  status: "completed",
  finished_at: "2026-03-12T00:00:00Z",
};

const newYearsEve: PublicBook = {
  id: "media-synthetic-boundary",
  title: "New Year's Eve",
  authors: [],
  status: "completed",
  finished_at: "2025-12-31T00:00:00Z",
};

const datedBooks: PublicBook[] = [
  coveredBook,
  cjkBook,
  winter,
  spring,
  newYearsEve,
  klara,
];

// The undated rows are their own part, as the server serves them: one
// undated, one whose recorded date is not a calendar date.
const undatedBooks: PublicBook[] = [
  {
    id: "media-synthetic-undated",
    title: "An Undated Book",
    authors: [],
    status: "completed",
  },
  {
    id: "media-synthetic-invalid-date",
    title: "A Book With an Invalid Date",
    authors: [],
    status: "completed",
    finished_at: "2026-02-31T00:00:00Z",
  },
];

const coverSvg =
  "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='80'><rect width='60' height='80' fill='#7c6f5f'/></svg>";

/** Route the books part, its undated rows and the covers with this spec's
 * fixtures; `installPilotFixtures` answers the run/summary/meta surface it
 * owns. Returns the year scopes the books part asked for, so a test can
 * prove the undated group's fetch is lazy. */
export async function installAlmanacBooksFixtures(page: Page) {
  await installPilotFixtures(page, "public", "populated", {
    undated: { books: 2 },
  });
  const requestedYears: string[] = [];
  await page.route("**/public/v1/books*", (route: Route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    requestedYears.push(`books:${year}`);
    if (year === "undated") return route.fulfill({ json: undatedBooks });
    // The server serves one year at a time: only that year's completions.
    const rows = datedBooks.filter(
      (book) => book.finished_at?.slice(0, 4) === year,
    );
    return route.fulfill({ json: rows });
  });
  await page.route("**/public/v1/media/**", (route: Route) =>
    route.fulfill({ contentType: "image/svg+xml", body: coverSvg }),
  );
  return { requestedYears };
}

/** The trend window needs a decade or more: one book per year, the index the
 * server would build for it, and no undated rows. `year` stays a string in
 * the index: it is JSON, where a leading zero is not a number. */
export async function installAlmanacTrendFixtures(page: Page) {
  await installPilotFixtures(page, "public");
  const years = Array.from({ length: 16 }, (_, index) => 2010 + index).filter(
    (year) => year !== 2018,
  );
  const requestedYears: string[] = [];
  await page.route("**/public/v1/meta*", (route: Route) =>
    route.fulfill({
      json: {
        generated_at: "2026-01-01T00:00:00Z",
        activity_count: 0,
        years: years
          .map((year) => ({
            year,
            activities: 0,
            books: 1,
            anime: 0,
            games: 0,
            manga: 0,
          }))
          .sort((a, b) => b.year - a.year),
        undated: { books: 0, anime: 0, games: 0, manga: 0 },
      },
    }),
  );
  await page.route("**/public/v1/books*", (route: Route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    requestedYears.push(`books:${year}`);
    if (year === "undated") return route.fulfill({ json: [] });
    return route.fulfill({
      json: years.includes(Number(year))
        ? [
            {
              id: String(year),
              title: `Book ${year}`,
              authors: [],
              status: "completed",
              finished_at: `${year}-06-01`,
            },
          ]
        : [],
    });
  });
  return { requestedYears, years };
}
