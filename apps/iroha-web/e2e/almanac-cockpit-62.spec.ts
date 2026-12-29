// Slice 62: the cockpit's Media routes (/library and /library/[id]) under the
// stored Almanac language. With `almanac` stored each route renders the
// Almanac composition — the paper-and-ink broadsheet with the stable
// `data-composition="almanac-media"` / `almanac-media-detail` hooks, the
// same filters, figures, charts, record grid and empty/loading states with
// the same accessible names Grapher's pages have, no Grapher tile class
// anywhere, and no horizontal overflow at 390px — and the library's family,
// status and year controls keep working. With nothing stored the routes
// render Grapher's compositions unchanged; those captures are also the
// states the lane measures at base and head for Grapher parity.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installLibraryFixtures } from "./library-fixtures";
import { storeAlmanac } from "./almanac-run-fixtures";
import { fakeSession } from "./session";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac library routes and the
// unchanged Grapher routes without rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function capture(page: Page, name: string) {
  return shotsDir
    ? (mkdirSync(shotsDir, { recursive: true }),
      page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true }))
    : Promise.resolve();
}

const animeId = "00000000-0000-4000-8000-000000000003";

// The detail payload the /library/[id] route reads through getMedia. The
// rated, completed anime season carries a cover, a CJK original title, one
// counted and two percent-only events, a provider update of the counted
// event's day and a related title, so every panel renders. The provider
// lists fewer episodes than were watched, as AniList does for some titles.
function detailPayload() {
  return {
    item: {
      id: animeId,
      title: "Synthetic anime",
      original_title: "シノプティック・アニメ",
      media_type: "anime_season",
      item_role: "standalone",
      status: "completed",
      rating: 8,
      position: 12,
      total: 10,
      unit: "episodes",
      cover_image_url:
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='130'%3E%3Crect width='90' height='130' fill='teal'/%3E%3C/svg%3E",
      completed_on: "2026-08-14",
      last_update_at: "2026-09-15T12:00:00Z",
    },
    work: {
      id: "work-1",
      work_kind: "anime",
      primary_title: "Synthetic anime",
      original_title: "シノプティック・アニメ",
      original_language: "ja",
      description: "A <i>synthetic</i> work record.",
    },
    progress: {
      status: "completed",
      unit: "episodes",
      position: 12,
      total: 10,
      completed_on: "2026-08-14",
      play_count: 1,
    },
    creators: [
      { id: "creator-1", name: "Synthetic director", role: "direction" },
    ],
    relations: [
      {
        id: "relation-1",
        relation_type: "SEQUEL",
        direction: "outgoing",
        related_item_id: "media-2",
        related_title: "Synthetic sequel",
        related_type: "movie",
      },
    ],
    events: [
      {
        id: "event-1",
        event_type: "progressed",
        event_at: "2026-08-10T12:00:00Z",
        unit: "episodes",
        position: 12,
        total: 10,
      },
      {
        id: "event-2",
        event_type: "progressed",
        event_at: "2026-08-01T12:00:00Z",
        progress_percent: 50,
      },
      {
        id: "event-3",
        event_type: "progressed",
        event_at: "2026-07-20T12:00:00Z",
        progress_percent: 20,
      },
    ],
    updates: [
      {
        id: "update-1",
        media_id: animeId,
        title: "Synthetic anime",
        original_title: "シノプティック・アニメ",
        source_kind: "anilist",
        change_kind: "provider_activity",
        time_basis: "provider_activity",
        observed_at: "2026-09-15T12:00:00Z",
        effective_at: "2026-08-10T12:00:00Z",
        status: "completed",
        unit: "episodes",
        position: 12,
        total: 10,
        repeat_count: 0,
      },
    ],
  };
}

// What the detail says in either language.
async function expectRecordFacts(page: Page) {
  const article = page.locator("article");
  // Finished past the listed total: the count alone, no total and no bar.
  const standing = article.getByLabel("Progress through the record");
  await expect(standing).toContainText("12 episodes");
  await expect(standing).toContainText("Finished 2026-08-14");
  await expect(standing).not.toContainText(/\/|%/);
  await expect(article.getByText("A synthetic work record.")).toBeVisible();

  // One row a day: the event and the provider update of 10 August are one,
  // and no row repeats the page's own title.
  const rows = article.locator(".history li");
  await expect(rows).toHaveText([
    /2026-08-10\s*Completed · Ep 12$/,
    /2026-08-01\s*50%$/,
    /2026-07-20\s*20%$/,
  ]);
  await expect(article.getByText("3 events · 1 provider update")).toBeVisible();

  await expect(
    article.getByRole("link", { name: "Synthetic sequel" }),
  ).toHaveAttribute("href", "/library/media-2");
  await expect(article.getByText("Sequel · Movie")).toBeVisible();
  await expect(
    article.getByText("Synthetic director (direction)"),
  ).toBeVisible();
}

async function installDetailFixture(page: Page) {
  const unknown: string[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/v1/media/${animeId}`) {
      return route.fulfill({ json: detailPayload() });
    }
    unknown.push(path);
    return route.fulfill({
      status: 404,
      json: { error: "Unknown fixture read" },
    });
  });
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    username: "synthetic-owner",
  });
  return { unknown };
}

async function noInlineOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scroll: Math.max(
      document.documentElement.scrollWidth,
      document.body.scrollWidth,
    ),
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);
}

test("almanac stored: the library renders the Almanac composition with working controls", async ({
  page,
}) => {
  const { unknown } = await installLibraryFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/library");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The Almanac composition, once, with no Grapher tile class anywhere.
  const composition = page.locator('[data-composition="almanac-media"]');
  await expect(composition).toHaveCount(1);
  await expect(page.locator(".grapher-media")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(0);
  await expect(page.locator(".focal-band")).toHaveCount(0);
  await expect(page.locator(".stat-tile")).toHaveCount(0);

  // Exactly one h1 — the page's name — as Grapher's header renders.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Library");

  // The ruled summary figures carry Grapher's labels and the fixture's values.
  const summary = page.getByRole("region", {
    name: "Library totals read state",
  });
  await expect(summary).toBeVisible();
  await expect(summary.getByText("3", { exact: true })).toBeVisible();
  for (const label of ["Library titles", "Completed", "In progress"]) {
    await expect(summary.getByText(label, { exact: true })).toBeVisible();
  }

  // The family tabs keep Grapher's names and actually filter.
  const familyNav = page.getByRole("navigation", { name: "Media family" });
  await expect(familyNav.getByRole("button", { name: "All" })).toBeVisible();
  await familyNav.getByRole("button", { name: "Anime" }).click();
  await expect(
    page.getByText("1 visible titles", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-composition="almanac-media"]')
      .getByText("Synthetic anime", { exact: true }),
  ).toBeVisible();
  await familyNav.getByRole("button", { name: "All" }).click();

  // The status filter keeps its options and filters too.
  const statusSelect = page.getByLabel("Status");
  await expect(statusSelect).toBeVisible();
  for (const option of [
    "All statuses",
    "In progress",
    "Completed",
    "Planned",
    "Abandoned",
  ]) {
    await expect(
      statusSelect.locator("option", { hasText: option }),
    ).toHaveCount(1);
  }
  await statusSelect.selectOption("planned");
  await expect(
    page.getByText("1 visible titles", { exact: true }),
  ).toBeVisible();
  await statusSelect.selectOption({ label: "All statuses" });

  // An empty selection says so in Grapher's wording.
  await statusSelect.selectOption("abandoned");
  await expect(
    page.getByText("No titles match this selection.", { exact: true }),
  ).toBeVisible();
  await statusSelect.selectOption({ label: "All statuses" });

  // The year filter keeps its Lifetime option and the fixture's years.
  const yearSelect = page.getByLabel("Completed year");
  await expect(
    yearSelect.locator('option[value=""]', { hasText: "Lifetime" }),
  ).toHaveCount(1);
  for (const year of ["2025", "2026"]) {
    await expect(yearSelect.locator("option", { hasText: year })).toHaveCount(
      1,
    );
  }
  await yearSelect.selectOption("2025");
  await expect(
    page.getByText("1 visible titles", { exact: true }),
  ).toBeVisible();
  // The control keeps showing the year it filtered by.
  await expect(yearSelect).toHaveValue("2025");
  await yearSelect.selectOption({ label: "Lifetime" });
  await expect(yearSelect).toHaveValue("");

  // The refresh control Grapher's header has is present.
  await expect(
    page.getByRole("button", { name: "Refresh library" }),
  ).toBeVisible();

  // The record grid holds every fixture row with its progress wording.
  const grid = page.locator(".almanac-media-grid");
  await expect(grid.getByRole("link")).toHaveCount(3);

  // The grid fills the page width on desktop: valid auto-fill tracks put
  // the cards in multiple columns, not one full-width row each. (At 390px
  // the same grid is covered by the no-inline-overflow check below.)
  const firstCard = await grid.getByRole("link").first().boundingBox();
  expect(firstCard, "the first media card is laid out").not.toBeNull();
  expect(
    firstCard!.width,
    "media cards sit in multiple columns on desktop",
  ).toBeLessThan(260);

  // The three charts draw: completions by year, score distribution, by kind.
  const charts = page.locator('[data-composition="almanac-media"] canvas');
  await expect(charts).toHaveCount(3);

  // The scope statements the page owns stay present.
  await expect(
    page.getByText("Observed totals:", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("Observed records:", { exact: false }),
  ).toBeVisible();

  await capture(page, "library-almanac-1280-light");
  expect(unknown).toEqual([]);
});

test("almanac stored: the record detail renders the Almanac composition", async ({
  page,
}) => {
  const { unknown } = await installDetailFixture(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto(`/library/${animeId}`);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  const composition = page.locator('[data-composition="almanac-media-detail"]');
  await expect(composition).toHaveCount(1);
  await expect(page.locator(".grapher-media-detail")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(0);

  // The back link and the one h1 with the CJK original title under it.
  await expect(
    page.getByRole("link", { name: "← Back to Library" }),
  ).toBeVisible();
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Synthetic anime");
  await expect(
    composition.getByText("シノプティック・アニメ", { exact: true }),
  ).toBeVisible();

  // The cover sits beside the title, not in a row of its own.
  const cover = (await composition.locator("img.cover").boundingBox())!;
  const title = (await h1.boundingBox())!;
  expect(title.x).toBeGreaterThan(cover.x + cover.width);
  expect(title.y).toBeLessThan(cover.y + cover.height);

  await expectRecordFacts(page);

  // The progress history chart draws.
  await expect(
    page.getByRole("region", { name: "Progress history" }).locator("canvas"),
  ).toBeVisible();

  await capture(page, "library-detail-almanac-1280-light");
  expect(unknown).toEqual([]);
});

for (const [label, route] of [
  ["library", "/library"],
  ["library detail", `/library/${animeId}`],
] as const) {
  test(`almanac stored, 390px dark: ${label} holds the broadsheet with no overflow`, async ({
    page,
  }) => {
    if (route === "/library") {
      await installLibraryFixtures(page);
    } else {
      await installDetailFixture(page);
    }
    await storeAlmanac(page);
    const viewport = { width: 390, height: 844 } satisfies ViewportSize;
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

    await page.goto(route);

    const hook =
      route === "/library"
        ? '[data-composition="almanac-media"]'
        : '[data-composition="almanac-media-detail"]';
    await expect(page.locator(hook)).toHaveCount(1);
    await noInlineOverflow(page);

    const name = route === "/library" ? "library" : "library-detail";
    await capture(page, `${name}-390-dark`);
  });
}

test("with grapher stored, the library routes render Grapher's compositions", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installLibraryFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/library");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator("section.grapher-media")).toBeVisible();
  await expect(page.locator('[data-composition="almanac-media"]')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "Library summary" }),
  ).toBeVisible();

  // The Grapher side of the parity measure: the same full-page captures at
  // base and head must hold the same pixels.
  await capture(page, "library-grapher-nothing-stored");

  await installDetailFixture(page);
  await page.goto(`/library/${animeId}`);
  await expect(page.locator("article.grapher-media-detail")).toBeVisible();
  await expectRecordFacts(page);
  await expect(
    page.locator('[data-composition="almanac-media-detail"]'),
  ).toHaveCount(0);
  await capture(page, "library-detail-grapher-nothing-stored");
});
