import { expect, test } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import { useDesignLanguage } from "./design-language";

// This spec pins Grapher's public markup, which is no longer the default on
// the archive: store Grapher before every load (ADR 0014).
test.beforeEach(async ({ page }) => {
  await useDesignLanguage(page, "grapher");
});

const anime = [
  {
    id: "mdi_1",
    title: "Frieren Season 1",
    format: "anime_season",
    status: "completed",
    progress_units: 28,
    progress_total: 28,
    started_at: "2026-01-02T00:00:00Z",
    finished_at: "2026-03-04T00:00:00Z",
  },
  {
    id: "mdi_2",
    title: "Dune Movie",
    format: "movie",
    status: "in_progress",
    progress_units: 12,
    progress_total: 24,
    started_at: "2026-02-01T00:00:00Z",
  },
];
const games = [
  {
    id: "mdi_3",
    title: "Hades",
    format: "game",
    status: "in_progress",
    progress_units: null,
    progress_total: null,
    started_at: "2026-02-01T00:00:00Z",
  },
];

const manga = [
  {
    id: "mdi_4",
    title: "Frieren Manga",
    format: "manga",
    status: "in_progress",
    progress_units: 12,
    // A manga counts volumes and no volume total is stored, so the archive
    // states the count in words instead of inventing a denominator.
    progress_total: null,
    started_at: "2026-02-01T00:00:00Z",
  },
  {
    id: "mdi_5",
    title: "Spice Novel",
    format: "light_novel",
    status: "completed",
    progress_units: 17,
    progress_total: 17,
    finished_at: "2026-04-05T00:00:00Z",
  },
];

test("anime and games tabs load lazily and render honest progress", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  const requested: string[] = [];
  for (const [part, json] of [
    ["anime", anime],
    ["games", games],
    ["manga", manga],
  ] as const) {
    await page.route(`**/public/v1/${part}*`, (route) => {
      requested.push(part);
      return route.fulfill({ json });
    });
  }
  await page.goto(PUBLIC_BASE_URL);
  expect(requested).toEqual([]);

  await page.getByRole("tab", { name: "Anime" }).click();
  const animeList = page.getByRole("region", { name: "Anime list" });
  await expect(animeList.getByText("Frieren Season 1")).toBeVisible();
  await expect(
    animeList.getByText("Anime season · Completed · 28/28"),
  ).toBeVisible();
  await expect(
    animeList.getByText("Movie · In progress · 12/24 episodes"),
  ).toBeVisible();
  // A known total earns a native, labelled bar; a finished row keeps none.
  const animeBar = animeList.getByRole("progressbar", {
    name: "12/24 episodes",
  });
  await expect(animeBar).toHaveJSProperty("value", 12);
  await expect(animeBar).toHaveJSProperty("max", 24);
  await expect(animeList.getByRole("progressbar")).toHaveCount(1);
  await expect(animeList.getByText("Finished 2026-03-04")).toBeVisible();
  expect(requested).toEqual(["anime"]);

  await page.getByRole("tab", { name: "Games" }).click();
  const gameList = page.getByRole("region", { name: "Games list" });
  await expect(gameList.getByText("Hades")).toBeVisible();
  await expect(
    gameList.getByText("Game · In progress", { exact: true }),
  ).toBeVisible();
  await expect(gameList.getByText("0/0")).toHaveCount(0);
  expect(requested).toEqual(["anime", "games"]);

  await page.getByRole("tab", { name: "Manga" }).click();
  await expect(page.getByText("progress counts volumes read")).toBeVisible();
  const mangaList = page.getByRole("region", { name: "Manga list" });
  await expect(mangaList.getByText("Frieren Manga")).toBeVisible();
  await expect(
    mangaList.getByText("Manga · In progress · 12 volumes read"),
  ).toBeVisible();
  // No volume total is stored, so the row states its count and draws no bar.
  await expect(mangaList.getByRole("progressbar")).toHaveCount(0);
  await expect(
    mangaList.getByText("Light novel · Completed · 17/17"),
  ).toBeVisible();
  await expect(mangaList.getByText("Finished 2026-04-05")).toBeVisible();
  expect(requested).toEqual(["anime", "games", "manga"]);

  await page.getByRole("tab", { name: "Anime" }).click();
  await expect(animeList).toBeVisible();
  expect(requested).toEqual(["anime", "games", "manga"]);
});

test("anime and games tabs say so when empty or unavailable", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/anime*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/public/v1/games*", (route) =>
    route.fulfill({ status: 503, json: { error: "synthetic failure" } }),
  );
  await page.route("**/public/v1/manga*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  await expect(page.getByText("No anime records yet.")).toBeVisible();
  await page.getByRole("tab", { name: "Games" }).click();
  await expect(
    page.getByText("Game list is temporarily unavailable."),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Manga" }).click();
  await expect(page.getByText("No manga records yet.")).toBeVisible();
  await page.getByRole("tab", { name: "Run" }).click();
  await expect(page.getByRole("heading", { name: "Activities" })).toBeVisible();
});

test("the manga tab says so when its part is unavailable", async ({ page }) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/manga*", (route) =>
    route.fulfill({ status: 503, json: { error: "synthetic failure" } }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Manga" }).click();
  await expect(
    page.getByText("Manga list is temporarily unavailable."),
  ).toBeVisible();
});

test("the five-tab list keeps roving tabindex and arrow navigation", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  const names = ["Run", "Books", "Anime", "Games", "Manga"];
  await expect(page.getByRole("tab")).toHaveText(names);
  await page.getByRole("tab", { name: "Run" }).focus();
  for (const name of names.slice(1)) {
    await page.keyboard.press("ArrowRight");
    const tab = page.getByRole("tab", { name });
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(tab).toHaveAttribute("tabindex", "0");
    await expect(page.getByRole("tab", { selected: false })).toHaveCount(4);
    await expect(page.locator('[role="tab"][tabindex="-1"]')).toHaveCount(4);
  }
  await expect(page.getByRole("tabpanel")).toHaveAttribute(
    "aria-labelledby",
    "archive-tab-manga",
  );
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Run" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Manga" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(page.getByRole("tab", { name: "Run" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Manga" })).toBeFocused();
});

test("a media family with no record in any year has no tab and is never fetched", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  // The live Games index: 0 in every year 2020-2026.
  await page.route("**/public/v1/meta*", (route) =>
    route.fulfill({
      json: {
        generated_at: "2026-03-01T00:00:00Z",
        years: [
          {
            year: 2026,
            activities: 3,
            books: 1,
            anime: 2,
            games: 0,
            manga: 2,
          },
          { year: 2025, activities: 0, books: 1, anime: 0, games: 0, manga: 0 },
        ],
      },
    }),
  );
  const fetched: string[] = [];
  for (const part of ["anime", "games", "manga"]) {
    await page.route(`**/public/v1/${part}*`, (route) => {
      fetched.push(part);
      return route.fulfill({ json: [] });
    });
  }
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tab")).toHaveText([
    "Run",
    "Books",
    "Anime",
    "Manga",
  ]);
  await expect(page.getByRole("tab", { name: "Games" })).toHaveCount(0);

  // The tablist still roves: four tabs, one selected, three at tabindex -1.
  await page.getByRole("tab", { name: "Run" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Books" })).toBeFocused();
  await expect(page.getByRole("tab", { selected: false })).toHaveCount(3);
  await expect(page.locator('[role="tab"][tabindex="-1"]')).toHaveCount(3);

  // A year change reloads the parts of the families that have a tab, and only
  // those: the hidden family stays unfetched.
  await page.getByLabel("Archive year").selectOption("2025");
  await expect(page.getByRole("tab")).toHaveText([
    "Run",
    "Books",
    "Anime",
    "Manga",
  ]);
  await page.getByRole("tab", { name: "Anime" }).click();
  await expect(page.getByText("No anime records yet.")).toBeVisible();
  expect(fetched).not.toContain("games");
});

test("an original title carries its language and an unknown one carries none", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/anime*", (route) =>
    route.fulfill({
      json: [
        {
          id: "mdi_ja",
          title: "Frieren: Beyond Journey's End",
          original_title: "葬送のフリーレン",
          original_language: "ja",
          format: "anime_season",
          status: "completed",
          progress_units: 28,
          progress_total: 28,
          finished_at: "2026-03-04T00:00:00Z",
        },
        {
          id: "mdi_unknown",
          title: "You and I Are Polar Opposites",
          original_title: "相反的你和我",
          format: "manga",
          status: "completed",
          progress_units: 12,
          progress_total: 12,
          finished_at: "2026-03-05T00:00:00Z",
        },
      ],
    }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();
  const list = page.getByRole("region", { name: "Anime list" });
  await expect(list.getByText("葬送のフリーレン")).toHaveAttribute(
    "lang",
    "ja",
  );
  // No recorded language: no lang attribute rather than a guess from the script.
  expect(
    await list
      .getByText("相反的你和我")
      .evaluate((el) => el.getAttribute("lang")),
  ).toBeNull();
  await expect(list.getByText("Frieren: Beyond Journey's End")).toBeVisible();
});

// The archive's Year control lists calendar years only: an undated record has
// no year to be offered as, so each media panel reaches its own undated rows
// from a group inside that panel.
const undatedMeta = (undated: Record<string, number>) => ({
  generated_at: "2026-01-01T00:00:00Z",
  activity_count: 0,
  years: [
    { year: 2026, activities: 0, books: 0, anime: 0, games: 0, manga: 0 },
  ],
  undated,
});

test("a family that is entirely undated keeps its tab, with no undated year option", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  const requested: string[] = [];
  await page.route("**/public/v1/meta*", (route) =>
    route.fulfill({
      json: undatedMeta({ books: 0, anime: 0, games: 1, manga: 0 }),
    }),
  );
  await page.route("**/public/v1/games*", (route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    requested.push(String(year));
    // The live archive: every game is undated, so no year holds one.
    return route.fulfill({ json: year === "undated" ? games : [] });
  });
  await page.goto(PUBLIC_BASE_URL);

  await expect(page.getByLabel("Archive year").locator("option")).toHaveText([
    "2026",
  ]);

  // Games exist only outside a year, and the tab must still be offered.
  const gamesTab = page.getByRole("tab", { name: "Games" });
  await expect(gamesTab).toBeVisible();
  await gamesTab.click();

  const group = page.locator("details.undated-group");
  await expect(group.locator("summary")).toHaveText("Date unavailable (1)");
  // The selected year holds no game, so the group starts open: the panel is
  // never empty above a closed toggle.
  await expect(group).toHaveAttribute("open", "");
  await expect(
    group
      .getByRole("region", { name: "Games list, date unavailable" })
      .getByText("Hades"),
  ).toBeVisible();
  expect(requested).toContain("undated");
});

test("an undated group lists its own rows when the year has records", async ({
  page,
}) => {
  await installPilotFixtures(page, "public", "populated", {
    undated: { anime: 1 },
  });
  const requested: string[] = [];
  const undatedAnime = [
    {
      id: "mdi_undated",
      title: "A Show With No Date",
      format: "anime_season",
      status: "completed",
      progress_units: 12,
      progress_total: 12,
    },
  ];
  await page.route("**/public/v1/anime*", (route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    requested.push(String(year));
    return route.fulfill({ json: year === "undated" ? undatedAnime : anime });
  });
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Anime" }).click();

  const group = page.locator("details.undated-group");
  await expect(group.locator("summary")).toHaveText("Date unavailable (1)");
  // The year holds anime, so the group stays closed until it is opened.
  await expect(group).not.toHaveAttribute("open", "");
  expect(requested).not.toContain("undated");

  await group.locator("summary").click();
  await expect(
    group
      .getByRole("region", { name: "Anime list, date unavailable" })
      .getByText("A Show With No Date"),
  ).toBeVisible();
  expect(requested).toContain("undated");
});

test("a coarse or logged date says what it is and never shows an invented day", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  // The shape the server publishes after the date resolution order: a
  // month-precision completion, then the provider's list-entry time labelled as
  // logged, then a year-precision start. Coarse dates sort at the end of their
  // own month or year, so this is also the server's order.
  const dated = [
    {
      id: "mdi_10",
      title: "Month Only",
      format: "manga",
      status: "completed",
      progress_units: 3,
      progress_total: 3,
      date: "2024-05-01",
      date_basis: "completed",
      date_precision: "month",
    },
    {
      id: "mdi_11",
      title: "Logged Only",
      format: "game",
      status: "in_progress",
      progress_units: null,
      progress_total: null,
      date: "2024-03-02",
      date_basis: "list_updated",
      date_precision: "day",
    },
    {
      id: "mdi_12",
      title: "Year Only",
      format: "one_shot",
      status: "completed",
      progress_units: null,
      progress_total: null,
      date: "2023-01-01",
      date_basis: "started",
      date_precision: "year",
    },
  ];
  await page.route("**/public/v1/manga*", (route) =>
    route.fulfill({ json: dated }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Manga" }).click();
  const mangaList = page.getByRole("region", { name: "Manga list" });

  // A month date reads as a month, under a month heading.
  await expect(mangaList.getByText("Finished May 2024")).toBeVisible();
  await expect(
    mangaList.getByRole("heading", { name: "May 2024" }),
  ).toBeVisible();
  // The representative first day is never printed as a day.
  await expect(mangaList.getByText("2024-05-01")).toHaveCount(0);

  // A provider list update is "logged", not "finished".
  await expect(mangaList.getByText("Logged 2024-03-02")).toBeVisible();
  await expect(mangaList.getByText("Finished 2024-03-02")).toHaveCount(0);

  // A year date reads as a year, with its own heading instead of a month.
  await expect(mangaList.getByText("Started 2023")).toBeVisible();
  await expect(mangaList.getByRole("heading", { name: "2023" })).toBeVisible();
});
