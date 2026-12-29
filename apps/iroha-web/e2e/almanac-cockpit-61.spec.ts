// The cockpit's Night pages follow the stored design language (slice 61).
// With `almanac` stored, /night renders Almanac's Sleep composition — the
// `data-composition="almanac-sleep"` hook, the masthead nameplate, the ruled
// stat figures and the sessions table with main-sleep/nap labels — and its
// primary controls keep working: the year filter reaches Lifetime and back
// to a year, and a table row still opens the session's detail route. The
// detail route /night/[id] renders the shared charts directly (no registry
// composition) but every surface reads on the Almanac shell: flat paper
// tiles with square corners, no glass gradient, no shadow, the nap badge
// in the language's own accent rather than Grapher's hardcoded violet, and
// the generic --border/--text-muted tokens resolving to the Almanac hairline
// rule and muted ink (not the Grapher navy rgb(36, 48, 71) and slate
// rgb(148, 163, 184) the app defaults carry). At 390px dark nothing
// overflows inline — measured on document.body and on each ruled figure
// itself, whose long duration values once ran past their column. With
// nothing stored both routes render Grapher's composition unchanged,
// including its own tile colours. The Almanac cases fail while the page
// imports Grapher's composition directly.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { installNightFixtures } from "./night-fixtures";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Night pages under Almanac
// without rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function capture(page: Page, name: string) {
  return shotsDir
    ? page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true })
    : Promise.resolve();
}

function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

// A nap session for the detail route: the one state whose badge Grapher
// paints with a hardcoded violet that no Almanac token carries. The id is
// the session the August table row opens, so the detail test can arrive the
// way a reader does — through the table — and its back link has the
// overview to return to.
const detailSession = {
  id: "synthetic-2026-08",
  wake_date: "2026-08-14",
  started_at: "2026-09-14T12:00:00Z",
  ended_at: "2026-09-14T13:00:00Z",
  time_in_bed_s: 3600,
  asleep_s: 3000,
  efficiency: 3000 / 3600,
  is_main_sleep: false,
  deep_s: 0,
  rem_s: 600,
  core_s: 2400,
  awake_s: 600,
  unspecified_s: 0,
  source: "synthetic",
};

async function installDetailRoutes(page: Page) {
  await page.route(`**/api/v1/sleep/${detailSession.id}`, (route) =>
    route.fulfill({ json: detailSession }),
  );
  await page.route(`**/api/v1/sleep/${detailSession.id}/segments`, (route) =>
    route.fulfill({
      json: [
        {
          id: "seg-core-1",
          stage: "core",
          started_at: "2026-08-14T12:00:00Z",
          ended_at: "2026-08-14T12:40:00Z",
          seq: 0,
        },
        {
          id: "seg-rem-1",
          stage: "rem",
          started_at: "2026-08-14T12:40:00Z",
          ended_at: "2026-08-14T12:50:00Z",
          seq: 1,
        },
        {
          id: "seg-core-2",
          stage: "core",
          started_at: "2026-08-14T12:50:00Z",
          ended_at: "2026-08-14T13:00:00Z",
          seq: 2,
        },
      ],
    }),
  );
}

test("almanac stored: /night renders the Almanac composition and its controls work", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installNightFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/night?date=2026-08");

  // The composition is Almanac's, and Grapher's is gone — no Grapher
  // composition root and no Grapher focal band anywhere on the page.
  const composition = page.locator('[data-composition="almanac-sleep"]');
  await expect(composition).toBeVisible();
  await expect(page.locator(".grapher-sleep")).toHaveCount(0);
  await expect(page.locator(".focal-band")).toHaveCount(0);

  // The masthead nameplate is the page's single h1.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("Night");

  // The ruled stat figures read the same totals Grapher's focal band does:
  // one main sleep of 7 h at 88% efficiency in this month.
  const statRow = page.getByRole("region", { name: "Sleep summary" });
  await expect(statRow).toBeVisible();
  await expect(statRow).toContainText("Average main sleep");
  await expect(statRow).toContainText("7:00:00");
  await expect(statRow).toContainText("88%");
  // Stages read as shares: a summed duration only grows with the scope.
  await expect(statRow).toContainText(/Deep \d+%/);

  // The ruled figures fit their columns at the archive width too: the long
  // duration values ("Deep 2:00:00") once ran past their ruled column at
  // the display figure size.
  const overviewValues = statRow.locator("p.stat").locator(".stat-value");
  const overviewFigureCount = await overviewValues.count();
  expect(overviewFigureCount, "the row's figures render").toBeGreaterThan(0);
  for (let index = 0; index < overviewFigureCount; index++) {
    const fit = await overviewValues.nth(index).evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }));
    expect(
      fit.scroll,
      `figure ${index + 1} of ${overviewFigureCount} fits its ruled column`,
    ).toBeLessThanOrEqual(fit.client);
  }

  // A single month derives no rhythm rollup buckets; its one night is too
  // short for the bar chart, so the page says what the night recorded.
  await expect(
    page.getByRole("region", { name: "Asleep time by night" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Single night recorded: 2026-08-14 · 7:00:00 asleep (88% efficiency).",
    ),
  ).toBeVisible();

  // The sessions table keeps its accessible name and the main-sleep label.
  const table = page.getByRole("table", {
    name: "Sleep session records",
    exact: true,
  });
  await expect(table).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "2026-08-14", exact: true }),
  ).toBeVisible();
  await expect(
    table.getByRole("cell", { name: "Main sleep", exact: true }),
  ).toBeVisible();

  // The year filter still drives the scope: Lifetime shows every observed
  // month plus the rhythm rollup's exact values, and a year switch narrows
  // it again.
  const yearFilter = page.getByLabel("Filter by year");
  await yearFilter.selectOption({ label: "Lifetime" });
  await expect(page).toHaveURL(/\/night\?scope=lifetime$/);
  await expect(table.locator("tbody tr")).toHaveCount(4);
  const rollupTable = page.getByRole("table", { name: "Exact rollup values" });
  await expect(rollupTable).toBeVisible();
  await expect(rollupTable.locator("tbody tr")).toHaveCount(2);
  await yearFilter.selectOption({ label: "2025" });
  await expect(page).toHaveURL(/\/night\?date=2025$/);
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(rollupTable).toBeVisible();

  await capture(page, "night-1280-light");

  // A session row still opens the detail route.
  await table.locator("tbody tr").first().click();
  await expect(page).toHaveURL(new RegExp("/night/synthetic-2025-09$"));
});

test("almanac stored at 390 dark: /night has no horizontal overflow", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installNightFixtures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

  await page.goto("/night?date=2026");

  await expect(
    page.locator('[data-composition="almanac-sleep"]'),
  ).toBeVisible();

  // documentElement alone once read 390 while the body ran 405: the
  // overflowing figure widened the body without widening the root, so both
  // are measured, and each ruled figure is measured against its own box —
  // "Deep 2:00:00" once ran 197px inside a 154px column.
  const overflow = await page.evaluate(() => ({
    root: {
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    },
    body: {
      scroll: document.body.scrollWidth,
      client: document.body.clientWidth,
    },
  }));
  expect(
    overflow.root.scroll,
    "the root does not overflow inline",
  ).toBeLessThanOrEqual(overflow.root.client);
  expect(
    overflow.body.scroll,
    "the body does not overflow inline",
  ).toBeLessThanOrEqual(overflow.body.client);

  const statValues = page
    .getByRole("region", { name: "Sleep summary" })
    .locator("p.stat")
    .locator(".stat-value");
  const figureCount = await statValues.count();
  expect(figureCount, "the row's figures render").toBeGreaterThan(0);
  for (let index = 0; index < figureCount; index++) {
    const fit = await statValues.nth(index).evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }));
    expect(
      fit.scroll,
      `figure ${index + 1} of ${figureCount} fits its ruled column at 390`,
    ).toBeLessThanOrEqual(fit.client);
  }

  await capture(page, "night-390-dark");
});

test("almanac stored: /night/[id] reads on the Almanac shell with no Grapher surface left", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installNightFixtures(page);
  await installDetailRoutes(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/night?date=2026-08");

  // A reader arrives through the overview's table: the row opens the
  // session's detail route.
  const overviewTable = page.getByRole("table", {
    name: "Sleep session records",
    exact: true,
  });
  await overviewTable.locator("tbody tr").first().click();
  await expect(page).toHaveURL(new RegExp(`/night/${detailSession.id}$`));

  // The page sits inside the Almanac shell and paints its paper.
  const shell = page.locator('[data-shell="almanac"]');
  await expect(shell).toBeVisible();

  // The nap session's detail loaded with its stage timeline.
  await expect(
    page.getByRole("heading", { name: "2026-08-14", exact: true }),
  ).toBeVisible();
  const badge = page.locator(".session-kind");
  await expect(badge).toHaveText("Nap");
  await expect(
    page.getByRole("heading", { name: "Sleep architecture" }),
  ).toBeVisible();

  // No Grapher tile surface is left: square corners, flat paper fill, no
  // glass gradient and no shadow — the Almanac tokens, resolved.
  const hero = page.locator(".hero-card");
  const surfaces = await hero.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      radius: style.borderRadius,
      image: style.backgroundImage,
      shadow: style.boxShadow,
      background: style.backgroundColor,
    };
  });
  expect(surfaces.radius, "square corners").toBe("0px");
  expect(surfaces.image, "no glass gradient").toBe("none");
  expect(surfaces.shadow, "no card shadow").toBe("none");

  // The nap badge reads the Almanac accent pair, not Grapher's hardcoded
  // violet (#8b6fd1): the light-mode Almanac accent-2 is #27506b.
  const napColor = await badge.evaluate((node) => getComputedStyle(node).color);
  expect(napColor).toBe("rgb(39, 80, 107)");

  // The shot is the detail route itself, captured while /night/[id] is
  // still displayed — the old call ran after the back click and filed the
  // overview under the detail's name.
  await capture(page, "night-detail-1280-light");

  // The back link still returns to the overview, and the table is there.
  await page.getByRole("link", { name: /Back to Night/ }).click();
  await expect(page).toHaveURL(/\/night\?date=2026-08$/);
  await expect(overviewTable).toBeVisible();
});

test("almanac stored at 390 dark: /night/[id] has no horizontal overflow", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installNightFixtures(page);
  await installDetailRoutes(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

  await page.goto(`/night/${detailSession.id}`);
  await expect(
    page.getByRole("heading", { name: "Sleep architecture" }),
  ).toBeVisible();

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // Every surface the detail paints through the generic tokens resolves to
  // the Almanac pair on the shell: the tiles and ruled boxes rim in the
  // soft hairline (rgb(58, 53, 42) in dark), the notes and labels read the
  // muted ink (rgb(163, 154, 134)) — never the Grapher navy rgb(36, 48, 71)
  // or slate rgb(148, 163, 184) the app defaults carry under these tokens.
  const rule = "rgb(58, 53, 42)";
  const muted = "rgb(163, 154, 134)";
  const ruled = [
    ".hero-card",
    ".architecture-card",
    ".evidence-card",
    ".metric-grid div",
  ];
  for (const selector of ruled) {
    const border = await page
      .locator(selector)
      .first()
      .evaluate((node) => getComputedStyle(node).borderTopColor);
    expect(
      border,
      `${selector} rims in the Almanac hairline, not Grapher navy`,
    ).toBe(rule);
  }
  const mutedText = [
    ".back-link",
    ".metric-grid span",
    ".chart-note",
    ".stage-summary span",
    /* StageEvidence's own ledger — not the first `table th` on the page,
       which is the shared SleepTimelineChart exact-values table whose
       component sets its table in --text by design. */
    ".segment-table th",
    ".evidence-note",
  ];
  for (const selector of mutedText) {
    const color = await page
      .locator(selector)
      .first()
      .evaluate((node) => getComputedStyle(node).color);
    expect(
      color,
      `${selector} reads the Almanac muted ink, not Grapher slate`,
    ).toBe(muted);
  }

  await capture(page, "night-detail-390-dark");
});

test("with grapher stored, /night renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installNightFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/night?date=2026-08");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-sleep")).toBeVisible();
  await expect(page.locator('[data-composition="almanac-sleep"]')).toHaveCount(
    0,
  );
  const table = page.getByRole("table", {
    name: "Sleep session records",
    exact: true,
  });
  await expect(table).toBeVisible();

  // Grapher's detail route keeps Grapher's own colours: the Almanac token
  // mapping lives under [data-language="almanac"], which nothing here sets,
  // so the navy rim and slate text the cockpit ships under Grapher stay.
  await installDetailRoutes(page);
  await page.goto(`/night/${detailSession.id}`);
  await expect(
    page.getByRole("heading", { name: "Sleep architecture" }),
  ).toBeVisible();
  const heroBorder = await page
    .locator(".hero-card")
    .evaluate((node) => getComputedStyle(node).borderTopColor);
  expect(heroBorder, "Grapher's navy rim is unchanged").toBe(
    "rgb(215, 227, 226)",
  );
  const backColor = await page
    .locator(".back-link")
    .evaluate((node) => getComputedStyle(node).color);
  expect(backColor, "Grapher's slate muted text is unchanged").toBe(
    "rgb(75, 95, 94)",
  );
});
