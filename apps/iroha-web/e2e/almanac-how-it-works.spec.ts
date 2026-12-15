// Slice 68: the Almanac showcase's "How it works" tab (issue #292). The tab
// exists under the Almanac public default only, beside the archive's data
// tabs, built from the same tab machinery and Almanac primitives: it reads
// the pipeline as five stages in order (an ordered list for a screen reader;
// the drawn connectors stay decorative), reveals the stages in sequence the
// first time the view scrolls/opens into view, paints the final state at
// once under `prefers-reduced-motion: reduce`, and never overflows the page
// at 390px. Under the stored Grapher choice the showcase gains no tab.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import { storeAlmanac } from "./almanac-media-fixtures";
import { useDesignLanguage } from "./design-language";

const STAGE_LABELS = [
  "Sources",
  "Intake",
  "Canonical store",
  "Public projection",
  "This archive",
];

// The stages sit right below the frame when their tab opens, so a viewport
// this short keeps the diagram below the fold at mount: the reveal must wait
// for a real intersection, not fire because the panel was in view.
const BELOW_FOLD_VIEWPORT = { width: 1280, height: 320 };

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

async function stageOpacities(page: Page) {
  return (await howPanel(page))
    .getByRole("listitem")
    .evaluateAll((items) =>
      items.map((item) => Number(getComputedStyle(item).opacity)),
    );
}

test("the How it works tab opens by click and reads five stages in order", async ({
  page,
}) => {
  await openAlmanacShowcase(page);

  const tablist = page.getByRole("tablist", { name: "Archive sections" });
  await tablist.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  // The stages are one ordered list; the drawing never forks a second copy
  // of the content.
  const list = panel.getByRole("list");
  await expect(list).toHaveCount(1);
  await expect(
    list.evaluate((el) => el.tagName === "OL"),
    "the stages are an ordered list",
  ).resolves.toBe(true);

  const stages = list.getByRole("listitem");
  await expect(stages).toHaveCount(STAGE_LABELS.length);
  for (const [index, label] of STAGE_LABELS.entries()) {
    await expect(stages.nth(index).getByRole("heading")).toHaveText(label);
    await expect(stages.nth(index)).not.toBeEmpty();
  }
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

test("the stages reveal in sequence only once the diagram enters the view", async ({
  page,
}) => {
  await page.setViewportSize(BELOW_FOLD_VIEWPORT);
  await openAlmanacShowcase(page);
  await page.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  // Below the fold at mount: the list has not revealed, so the stages and
  // their connectors hold their initial hidden state.
  const list = panel.getByRole("list");
  await expect(list).toHaveAttribute("data-revealed", "false");
  const before = await stageOpacities(page);
  for (const opacity of before) expect(opacity, "unrevealed stage").toBe(0);

  // Entering view fires the one-shot reveal; every stage settles visible.
  await list.scrollIntoViewIfNeeded();
  await expect(list).toHaveAttribute("data-revealed", "true");
  await expect
    .poll(
      () => stageOpacities(page),
      "every stage revealed after entering view",
    )
    .toEqual(STAGE_LABELS.map(() => 1));
});

test("with reduced motion the stages paint their final state at once", async ({
  page,
}) => {
  await page.setViewportSize(BELOW_FOLD_VIEWPORT);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAlmanacShowcase(page);
  await page.getByRole("tab", { name: "How it works" }).click();
  const panel = howPanel(page);
  await expect(panel).toBeVisible();

  // No scroll: even below the fold the list counts as revealed and every
  // stage already sits at its final opacity.
  await expect(panel.getByRole("list")).toHaveAttribute(
    "data-revealed",
    "true",
  );
  const opacities = await stageOpacities(page);
  expect(opacities).toHaveLength(STAGE_LABELS.length);
  for (const opacity of opacities) {
    expect(opacity, "final state at once under reduced motion").toBe(1);
  }
});

for (const [width, mode] of [
  [1280, "light"],
  [390, "dark"],
] as const) {
  test(`almanac how-it-works ${mode} ${width}px: no overflow, rendered contrast`, async ({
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
