// Today under the stored Almanac language: the visible design control in the
// user menu switches the cockpit to Almanac and back and the choice survives
// a reload, and Today then renders Almanac's composition — the masthead with
// the current year and dateline, one ruled figure per activity ring with its
// value and goal and no ring SVG, the activities and sleep columns, the
// briefing with a drop cap, and the media ledger whose CJK titles wrap
// without overflow at 390px — with exactly one h1 and rendered contrast in
// light and dark. Another cockpit route keeps Grapher's composition under
// Almanac. Every assertion on a located element first asserts it exists.
// Fixtures live in almanac-today-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { installAlmanacTodayFixtures } from "./almanac-today-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";

// When E2E_SHOTS_DIR is set, the capture tests write the two Almanac Today
// shots there instead of skipping capture; nothing runs without it.
const shotsDir = process.env.E2E_SHOTS_DIR;

function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

// Same expression as the composition's dateline helper: the canonical day
// string parsed at UTC, so the expectation cannot drift with a zone.
function expectedDateline(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

test("the design control switches Today to Almanac and back, and the choice survives a reload", async ({
  page,
}) => {
  const { unknown } = await installAlmanacTodayFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/today");

  const menuButton = page.getByRole("button", { name: /Account menu for/ });
  await expect(menuButton).toBeVisible();
  await menuButton.click();
  const almanacOption = page.getByRole("menuitemradio", {
    name: "Almanac (preview)",
  });
  await expect(almanacOption).toBeVisible();
  const grapherOption = page.getByRole("menuitemradio", { name: "Grapher" });
  await expect(grapherOption).toBeVisible();
  await expect(grapherOption).toHaveAttribute("aria-checked", "true");
  await almanacOption.click();

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const masthead = page.getByRole("heading", { name: "The Iroha Daily" });
  await expect(masthead).toBeVisible();
  const stored = await page.evaluate(() =>
    localStorage.getItem("iroha-design-language"),
  );
  expect(stored).toBe("almanac");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  await expect(
    page.getByRole("heading", { name: "The Iroha Daily" }),
  ).toBeVisible();

  await menuButton.click();
  await expect(grapherOption).toBeVisible();
  await grapherOption.click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(
    page.getByRole("heading", { name: "What did this day contain?" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  expect(unknown).toEqual([]);
});

test("Today under Almanac renders the masthead, ruled figures, columns, briefing and ledger", async ({
  page,
}) => {
  const { day, unknown } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/today");

  // Exactly one h1, the masthead's, with the volume year and the dateline.
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText("The Iroha Daily");
  await expect(
    page.getByText(`Vol. ${day.slice(0, 4)} · Personal Edition`),
  ).toBeVisible();
  await expect(page.getByText(expectedDateline(day))).toBeVisible();

  // The rings became ruled figures (D3): no ring SVG anywhere.
  await expect(page.getByRole("img", { name: "Activity rings" })).toHaveCount(
    0,
  );

  const figures = page.getByRole("region", {
    name: "The day in figures",
    exact: true,
  });
  await expect(figures).toBeVisible();
  const move = figures.locator(".fig", { hasText: "Move" });
  await expect(move).toBeVisible();
  await expect(move.getByText("512", { exact: true })).toBeVisible();
  await expect(move.getByText("/ 600 kcal")).toBeVisible();
  await expect(move.getByText("85% of goal")).toBeVisible();
  const exercise = figures.locator(".fig", { hasText: "Exercise" });
  await expect(exercise).toBeVisible();
  await expect(exercise.getByText("38", { exact: true })).toBeVisible();
  await expect(exercise.getByText("/ 45 min")).toBeVisible();
  const stand = figures.locator(".fig", { hasText: "Stand" });
  await expect(stand).toBeVisible();
  await expect(stand.getByText("9", { exact: true })).toBeVisible();
  await expect(stand.getByText("/ 12 h")).toBeVisible();
  await expect(figures.locator(".prog")).toHaveCount(3);
  await expect(figures.getByText("13,509")).toBeVisible();

  const activities = page.getByRole("region", {
    name: "Activities",
    exact: true,
  });
  await expect(activities).toBeVisible();
  const walk = activities.getByRole("button", { name: /Morning Walk/ });
  await expect(walk).toBeVisible();
  await expect(walk).toContainText("07:12");
  const elliptical = activities.getByRole("button", { name: /Elliptical/ });
  await expect(elliptical).toBeVisible();
  await expect(elliptical).toContainText("20:43");

  const sleep = page.getByRole("region", { name: "Sleep", exact: true });
  await expect(sleep).toBeVisible();
  await expect(sleep.getByText("7 h 18 min asleep")).toBeVisible();
  await expect(sleep.getByText(/23:00 → 07:20/)).toBeVisible();
  await expect(sleep.getByText(/97% efficiency/)).toBeVisible();
  await expect(sleep.getByText(/Deep 1 h 30 min/)).toBeVisible();

  const briefing = page.getByRole("region", { name: "Briefing", exact: true });
  await expect(briefing).toBeVisible();
  const lede = briefing.locator("p.lede");
  await expect(lede).toBeVisible();
  await expect(lede).toContainText("512 of 600 kcal toward Move (85%).");
  await expect(lede).toContainText("Slept 7 h 18 min at 97% efficiency.");
  await expect(lede).toContainText("2 sessions logged.");
  await expect(lede).toContainText("5 media records.");
  // The lede begins "512 of 600 kcal...": a leading figure reads whole. The
  // drop cap belongs to letters, so the ::first-letter pseudo carries no
  // oversized glyph here and cannot split "512" into a "5" cap over a "12
  // of 600" line; the lede's first word is the record's own number.
  const ledeText = (await lede.textContent()) ?? "";
  expect(ledeText.trim().split(/\s+/)[0]).toBe("512");
  const plainSizes = await lede.evaluate((node) => ({
    paragraph: parseFloat(getComputedStyle(node).fontSize),
    firstLetter: parseFloat(getComputedStyle(node, "::first-letter").fontSize),
  }));
  expect(plainSizes.firstLetter).toBeLessThanOrEqual(plainSizes.paragraph);
  // A briefing that begins with a letter keeps the cap — covered on the
  // no-goals fixture day, whose lede starts "No goal recorded against Move.".

  const ledger = page.getByRole("region", {
    name: "Media ledger",
    exact: true,
  });
  await expect(ledger).toBeVisible();
  const cjkEntry = ledger.getByText(
    "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
  );
  await expect(cjkEntry).toBeVisible();
  // The wording lines and the ledger's own buttons belong to the rows, not
  // the dated updates rendered below them.
  const ledgerRows = ledger.locator("ul.ledger");
  await expect(ledgerRows).toBeVisible();
  const nia = ledgerRows.getByRole("button", {
    name: /Nia Liston: The Merciless Maiden/,
  });
  await expect(nia).toBeVisible();
  await expect(ledgerRows.getByText("Ep 3")).toBeVisible();
  await expect(ledgerRows.getByText("62%")).toBeVisible();
  await expect(ledger.getByText("Dated provider updates")).toBeVisible();

  // The dated updates are Almanac ledger rows, not Grapher's bordered card:
  // ruled rows on the almanac tokens — square corners, hairline top rule
  // only, no card background tint, no accent dot.
  const updatesList = ledger.locator("ul.almanac-updates");
  await expect(updatesList).toBeVisible();
  const updateRow = updatesList.locator("li").first();
  await expect(updateRow).toBeVisible();
  const updateTitle = updateRow.getByRole("button", {
    name: /Nia Liston: The Merciless Maiden/,
  });
  await expect(updateTitle).toBeVisible();
  await expect(updateRow.getByText("Library updated")).toBeVisible();
  await expect(updateRow.getByText("provider recorded")).toBeVisible();
  await expect(updateRow.getByText(day)).toBeVisible();
  const rowStyle = await updateRow.evaluate((node) => {
    const s = getComputedStyle(node);
    return {
      radius: parseFloat(s.borderRadius),
      left: parseFloat(s.borderLeftWidth),
      right: parseFloat(s.borderRightWidth),
      bottom: parseFloat(s.borderBottomWidth),
      top: parseFloat(s.borderTopWidth),
    };
  });
  expect(rowStyle.radius, "no card radius").toBe(0);
  expect(rowStyle.left, "no left border").toBe(0);
  expect(rowStyle.right, "no right border").toBe(0);
  expect(rowStyle.bottom, "no bottom border").toBe(0);
  expect(rowStyle.top, "the ruled hairline").toBeGreaterThan(0);
  await expect(updateRow.locator(".media-update-mark")).toHaveCount(0);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/today-almanac-1280-light.png`,
      fullPage: true,
    });
  }
  expect(unknown).toEqual([]);
});

test("Today under Almanac at 390px dark: CJK ledger titles wrap, nothing overflows", async ({
  page,
}) => {
  const { unknown } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/today");

  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  const ledger = page.getByRole("region", {
    name: "Media ledger",
    exact: true,
  });
  await expect(ledger).toBeVisible();
  const cjkEntry = ledger.getByText(
    "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
  );
  await expect(cjkEntry).toBeVisible();

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  // The CJK title wraps inside the ledger row: its box stays within the
  // viewport, and one unwrapped line of this title would be far wider than
  // the ledger column could hold.
  const box = await cjkEntry.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.width).toBeLessThan(340);
  }

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/today-almanac-390-dark.png`,
      fullPage: true,
    });
  }
  expect(unknown).toEqual([]);
});

test("Today under Almanac: a day without a daily row says what is missing", async ({
  page,
}) => {
  const { bareDay, unknown } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`/today?date=${bareDay}`);

  // The day has records (sessions, sleep) but no daily row, so the figures
  // column says which figures are missing instead of drawing a blank body.
  const figures = page.getByRole("region", {
    name: "The day in figures",
    exact: true,
  });
  await expect(figures).toBeVisible();
  await expect(
    figures.getByText("No activity rings recorded for this day."),
  ).toBeVisible();
  await expect(
    figures.getByText("No steps recorded for this day."),
  ).toBeVisible();
  await expect(figures.locator(".fig")).toHaveCount(0);
  const activities = page.getByRole("region", {
    name: "Activities",
    exact: true,
  });
  await expect(
    activities.getByRole("button", { name: /Morning Walk/ }),
  ).toBeVisible();
  expect(unknown).toEqual([]);
});

test("Today under Almanac: a briefing that begins with a letter keeps its drop cap", async ({
  page,
}) => {
  const { noGoalsDay } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`/today?date=${noGoalsDay}`);

  const lede = page
    .getByRole("region", { name: "Briefing", exact: true })
    .locator("p.lede");
  await expect(lede).toContainText("No goal recorded against Move.");
  const sizes = await lede.evaluate((node) => ({
    paragraph: parseFloat(getComputedStyle(node).fontSize),
    firstLetter: parseFloat(getComputedStyle(node, "::first-letter").fontSize),
  }));
  expect(sizes.firstLetter).toBeGreaterThan(sizes.paragraph * 2);
});

test("Today under Almanac holds rendered text contrast in light and dark", async ({
  page,
}) => {
  await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    // A reload per mode so the contrast renders from the mode's own palette.
    await page.goto("/today");
    await expect(
      page.getByRole("heading", { name: "The Iroha Daily" }),
    ).toBeVisible();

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
  }
});

test("another cockpit route still renders Grapher's composition under Almanac", async ({
  page,
}) => {
  // Motion is Almanac's own composition since slice 59 and Overview is
  // since slice 63, so the unported route this case walks is Night
  // (Sleep), whose overview read the pilot fixtures serve.
  await installPilotFixtures(page, "overview");
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/night");

  const header = page.getByRole("region", {
    name: "Night header",
    exact: true,
  });
  await expect(header).toBeVisible();
  const nightH1 = header.getByRole("heading", { name: "Night" });
  await expect(nightH1).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "The Iroha Daily" }),
  ).toHaveCount(0);
});
