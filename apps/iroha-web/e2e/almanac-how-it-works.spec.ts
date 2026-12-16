// Slice 68: the Almanac showcase's "How it works" tab (issue #292). The tab
// exists under the Almanac public default only, beside the archive's data
// tabs, built from the same tab machinery and Almanac primitives. The
// owner's trim pass (2026-12-16) removed the five-stage prose wall and its
// staged reveal, so the two Archify-style diagrams carry the tab and the
// panel holds no list at all. Under the stored Grapher choice the showcase
// gains no tab.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import { storeAlmanac } from "./almanac-media-fixtures";
import { useDesignLanguage } from "./design-language";

const shotsDir = process.env.E2E_SHOTS_DIR;

async function openAlmanacShowcase(page: Page) {
  await installPilotFixtures(page, "public");
  await storeAlmanac(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();
}

function howPanel(page: Page) {
  return page.getByRole("tabpanel", { name: "How it works" });
}

test("the How it works tab opens by click and leads with the two diagrams", async ({
  page,
}) => {
  await openAlmanacShowcase(page);

  const tablist = page.getByRole("tablist", { name: "Archive sections" });
  await tablist.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  // The diagrams carry the tab; the old five-stage prose wall is gone, so
  // the panel holds no list (the privacy ledgers are description lists).
  await expect(panel.getByRole("list")).toHaveCount(0);
  await expect(
    panel.getByRole("group", { name: /archive pipeline from sources/i }),
  ).toBeVisible();
  await expect(
    panel.getByRole("group", { name: /source priority reconciles/i }),
  ).toBeVisible();
});

test("the How it works tab walks with the keyboard like the other sections", async ({
  page,
}) => {
  await openAlmanacShowcase(page);

  // How it works is the archive's last tab, so End reaches it regardless of
  // which media families the fixtures put between Books and it.
  const tablist = page.getByRole("tablist", { name: "Archive sections" });
  await tablist.getByRole("tab", { name: "Run" }).click();
  await page.keyboard.press("End");
  await expect(
    tablist.getByRole("tab", { name: "How it works" }),
  ).toBeFocused();
  await expect(howPanel(page)).toBeVisible();
  await page.keyboard.press("Home");
  await expect(tablist.getByRole("tab", { name: "Run" })).toBeFocused();
});

test("the pipeline diagrams draw with nodes that trace, lock and hop", async ({
  page,
}) => {
  await openAlmanacShowcase(page);
  await page.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  // Both boards draw from their typed specs; the trimmed tab holds no list
  // beside the diagrams' dl ledgers.
  const board = panel.getByRole("group", {
    name: /archive pipeline from sources/i,
  });
  await expect(board).toBeVisible();
  await expect(
    panel.getByRole("group", { name: /source priority reconciles/i }),
  ).toBeVisible();
  await expect(panel.getByRole("list")).toHaveCount(0);

  // Selecting a node locks it and speaks its contract in the passport.
  const passport = panel.locator(".passport").first();
  const gate = board.getByRole("button", { name: /^Privacy gate\. / });
  await gate.click();
  await expect(gate).toHaveAttribute("aria-pressed", "true");
  await expect(
    passport.getByRole("heading", { name: "Privacy gate" }),
  ).toBeVisible();
  await expect(passport.getByText("Validated snapshot")).toBeVisible();

  // Locking Raw evidence dims the unconnected archive node, keeps the
  // connected sources lit, and offers its neighborhood as jump chips.
  await board.getByRole("button", { name: /^Raw evidence\. / }).click();
  await expect(
    board.getByRole("button", { name: /^This archive\. / }),
  ).toHaveClass(/dim/);
  await expect(
    board.getByRole("button", { name: /^Apple Health\. / }),
  ).not.toHaveClass(/dim/);
  // Two hops downstream the passport offers only the direct neighbors, so
  // the jump chip is the canonical store the feeds-into row carries.
  const feedsInto = passport.locator(".chips", { hasText: "Feeds into" });
  const hop = feedsInto.getByRole("button", { name: "Canonical store" });
  await expect(hop).toHaveCount(1);
  await hop.click();
  await expect(
    passport.getByRole("heading", { name: "Canonical store" }),
  ).toBeVisible();

  // Clear selection resets the passport to its empty state.
  await passport.getByRole("button", { name: "Clear selection" }).click();
  await expect(
    passport.getByText("Select a node to read its contract."),
  ).toBeVisible();
});

test("the variant lens lights only its edge kind", async ({ page }) => {
  await openAlmanacShowcase(page);
  await page.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  const board = panel.getByRole("group", {
    name: /archive pipeline from sources/i,
  });
  // The toolbar rides the first diagram block, outside its svg board.
  const toolbar = panel.locator(".diagram").first().getByRole("toolbar");

  // A pill label rides its edge's g, so the dim class lands there.
  const pillDimmed = (label: string) =>
    board
      .getByText(label, { exact: true })
      .evaluate((el) => el.closest("g")?.classList.contains("dim") ?? true);

  // "All" lights both the primary haul and the gate path.
  await toolbar.getByRole("button", { name: "All", exact: true }).click();
  expect(await pillDimmed("parser version")).toBe(false);
  expect(await pillDimmed("sanitize")).toBe(false);

  // The privacy-gate lens dims the primary haul and lights the gate path.
  await toolbar
    .getByRole("button", { name: "Privacy gate", exact: true })
    .click();
  expect(await pillDimmed("parser version")).toBe(true);
  expect(await pillDimmed("sanitize")).toBe(false);
});

for (const [width, mode] of [
  [1280, "light"],
  [390, "dark"],
] as const) {
  test(`almanac how-it-works ${mode} ${width}px: no inline overflow`, async ({
    page,
  }) => {
    const height = 800;
    await page.setViewportSize({ width, height } satisfies ViewportSize);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await openAlmanacShowcase(page);
    await page.getByRole("tab", { name: "How it works" }).click();
    await expect(howPanel(page)).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scroll,
      "the page does not overflow inline",
    ).toBeLessThanOrEqual(overflow.client);

    if (shotsDir)
      await page.screenshot({
        path: `${shotsDir}/how-it-works-${width}-${mode}.png`,
      });
  });
}

test("under Grapher the showcase gains no How it works tab", async ({
  page,
}) => {
  // Grapher is no longer the archive default; opt in (ADR 0014).
  await useDesignLanguage(page, "grapher");
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.getByRole("tabpanel", { name: "Run" })).toBeVisible();

  await expect(page.getByRole("tab", { name: "How it works" })).toHaveCount(0);
  await expect(howPanel(page)).toHaveCount(0);
});
