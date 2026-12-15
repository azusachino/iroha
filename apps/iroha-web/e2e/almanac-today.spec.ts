// Today under the stored Almanac language: the visible design control in the
// user menu switches the cockpit to Almanac and back and the choice survives
// a reload, and Today then renders Almanac's composition — the masthead with
// the current year and dateline, the day's activity rings as a ring gauge
// with the value / goal numbers readable beside it (the 2026-12-15 amendment
// reverses ADR-0014 D3), the steps figure, the activities and sleep columns,
// and the media ledger across the full row whose CJK titles wrap without
// overflow at 390px — with no Briefing section, no "goal from" provenance
// text, exactly one h1, no background or outer border of its own (the
// cockpit shell owns the surface), and rendered contrast in light and dark.
// Another cockpit route keeps Grapher's composition under Almanac. Every
// assertion on a located element first asserts it exists.
// Fixtures live in almanac-today-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { installAlmanacTodayFixtures } from "./almanac-today-fixtures";
import { installNightFixtures } from "./night-fixtures";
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

test("Today under Almanac renders the masthead, rings, figures, columns and ledger", async ({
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

  // The figures column opens with the day's rings: one gauge, three arcs,
  // and the value / goal numbers readable beside it.
  const figures = page.getByRole("region", {
    name: "The day in figures",
    exact: true,
  });
  await expect(figures).toBeVisible();
  const gauge = figures.getByRole("img", { name: "Activity rings" });
  await expect(gauge).toBeVisible();
  await expect(gauge.locator("circle.arc")).toHaveCount(3);
  const arcs = await gauge
    .locator("circle.arc")
    .evaluateAll((nodes) =>
      nodes.map((node) => parseFloat(getComputedStyle(node).strokeDasharray)),
    );
  for (const arc of arcs)
    expect(arc, "each ring draws its arc").toBeGreaterThan(0);
  await expect(figures.getByText("512", { exact: true })).toBeVisible();
  await expect(figures.getByText("/ 600 kcal")).toBeVisible();
  await expect(figures.getByText("85% of goal")).toBeVisible();
  await expect(figures.getByText("38", { exact: true })).toBeVisible();
  await expect(figures.getByText("/ 45 min")).toBeVisible();
  await expect(figures.getByText("9", { exact: true })).toBeVisible();
  await expect(figures.getByText("/ 12 h")).toBeVisible();
  // The Briefing is gone (owner feedback on rc10): it restated the figures.
  await expect(page.getByRole("heading", { name: "Briefing" })).toHaveCount(0);
  await expect(page.getByText(/goal from/i)).toHaveCount(0);
  // Steps stays a ruled figure; the rings' progress rules are gone with the
  // figures that carried them — the ring gauge is the progress.
  await expect(figures.locator(".fig")).toHaveCount(1);
  await expect(figures.locator(".prog")).toHaveCount(0);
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

test("Today under Almanac: a day with no goal and no history says so beside its rings", async ({
  page,
}) => {
  const { noGoalsDay, unknown } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`/today?date=${noGoalsDay}`);

  // The day carries values but no goals and no recorded history, so the
  // gauge draws tracks only and every legend line keeps the honest note.
  const figures = page.getByRole("region", {
    name: "The day in figures",
    exact: true,
  });
  await expect(figures).toBeVisible();
  const gauge = figures.getByRole("img", { name: "Activity rings" });
  await expect(gauge).toBeVisible();
  await expect(gauge.locator("circle.arc")).toHaveCount(0);
  await expect(
    figures.getByText("no goal recorded · no recent history"),
  ).toHaveCount(3);
  await expect(figures.getByText("512", { exact: true })).toBeVisible();
  await expect(page.getByText(/goal from/i)).toHaveCount(0);
  expect(unknown).toEqual([]);
});

test("Today under Almanac is one page: no background or outer border of its own", async ({
  page,
}) => {
  const { unknown } = await installAlmanacTodayFixtures(page);
  await storeAlmanac(page);
  // The cockpit shell owns the page surface (slice 57); Today paints no
  // boxed paper block inside it, and the day scrubber rendered into the
  // composition as its controls resolves the Almanac rule token, not
  // Grapher's border colour.
  for (const { width, height, scheme } of [
    { width: 1280, height: 900, scheme: "light" },
    { width: 390, height: 844, scheme: "dark" },
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/today");

    const today = page.locator("section.almanac-today");
    await expect(today).toBeVisible();
    const surface = await today.evaluate((node) => {
      const s = getComputedStyle(node);
      // Resolve the Almanac soft rule through a probe element so the
      // expected colour comes from the tokens themselves, not a hex copy
      // in this spec.
      const probe = document.createElement("span");
      probe.style.color = "var(--almanac-rule-soft)";
      node.appendChild(probe);
      const ruleSoft = getComputedStyle(probe).color;
      probe.remove();
      const nav = node.querySelector<HTMLElement>(".scrubber .nav");
      return {
        background: s.backgroundColor,
        borders: [
          s.borderTopWidth,
          s.borderRightWidth,
          s.borderBottomWidth,
          s.borderLeftWidth,
        ],
        navBorder: nav ? getComputedStyle(nav).borderTopColor : null,
        ruleSoft,
      };
    });
    expect(surface.background, "no background of its own").toBe(
      "rgba(0, 0, 0, 0)",
    );
    for (const border of surface.borders) {
      expect(border, "no outer border").toBe("0px");
    }
    expect(surface.navBorder, "controls use the Almanac rule token").toBe(
      surface.ruleSoft,
    );
  }
  expect(unknown).toEqual([]);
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

test("every cockpit route renders its own language's composition under Almanac", async ({
  page,
}) => {
  // Slice 50 pinned Motion, slice 63 pinned Overview and this case walked
  // Night as the last unported route still rendering Grapher's composition
  // under Almanac. Slice 65 completed the port — every cockpit route owns
  // an Almanac composition — so the case now walks Night asserting the
  // merged contract: its own composition, exactly one h1, and none of
  // another page's composition (Today's nameplate) bleeding in.
  await installNightFixtures(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/night");

  await expect(
    page.locator('[data-composition="almanac-sleep"]'),
  ).toBeVisible();
  const nightH1 = page.getByRole("heading", { name: "Night", exact: true });
  await expect(nightH1).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "The Iroha Daily" }),
  ).toHaveCount(0);
});
