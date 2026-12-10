import { expect, test } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";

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
    progress_total: 24,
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
    animeList.getByText("Movie · In progress · 12/24"),
  ).toBeVisible();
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
    mangaList.getByText("Manga · In progress · 12/24"),
  ).toBeVisible();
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
