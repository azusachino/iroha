// The cockpit shell follows the stored design language. With `almanac`
// stored, the frame around every cockpit page is the Almanac broadsheet —
// the paper surface with the `data-shell="almanac"` hook, the ear row
// (brand, command palette, theme toggle, account), the centred small-caps
// navigation with the same routes and accessible names as Grapher's shell,
// the current page marked `aria-current`, a disclosure group that opens by
// pointer and keyboard, and a quiet ruled footer — and it survives client
// navigation from /today to /overview. With nothing stored the cockpit
// renders Grapher's rail shell unchanged. The Almanac cases fail when the
// cockpit layout hard-codes Grapher's shell.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installAlmanacTodayFixtures } from "./almanac-today-fixtures";
import { installPilotFixtures } from "./pilot-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the cockpit under the Almanac
// shell without rerunning the suite by hand.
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

function storeGrapher(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "grapher");
  });
}

async function openGroupPopover(page: Page, group: string, item: string) {
  const menu = page.getByRole("group", { name: group });
  const trigger = menu.getByRole("button", { name: group });
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const itemLink = menu.getByRole("link", { name: item });
  await expect(itemLink).toBeVisible();
  return { menu, trigger, itemLink };
}

test("almanac stored: the cockpit renders the Almanac shell, and nav navigates with aria-current", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installAlmanacTodayFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/today");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  // The shell is Almanac's, and Grapher's rail is gone.
  const shell = page.locator('[data-shell="almanac"]');
  await expect(shell).toBeVisible();
  await expect(page.locator(".grapher-site")).toHaveCount(0);

  // The shell keeps the Grapher contract: the same brand link, the same
  // primary navigation with the same accessible names, and the same action
  // controls.
  await expect(
    shell.getByRole("link", { name: "iroha — sound and flower" }),
  ).toBeVisible();
  const nav = shell.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav).toBeVisible();
  await expect(
    shell.getByRole("button", { name: "Open command palette" }),
  ).toBeVisible();

  // The current page is marked, in the host's own markup.
  const todayLink = nav.getByRole("link", { name: "Today" });
  await expect(todayLink).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Overview" })).not.toHaveAttribute(
    "aria-current",
    "page",
  );

  // A disclosure group opens and closes, as in Grapher's shell.
  const { trigger } = await openGroupPopover(page, "Domains", "Motion");
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  // Every top-level nav entry navigates, and `aria-current` moves.
  await nav.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(shell).toBeVisible();
  const navAfter = shell.getByRole("navigation", {
    name: "Primary navigation",
  });
  await expect(
    navAfter.getByRole("link", { name: "Overview" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    navAfter.getByRole("link", { name: "Today" }),
  ).not.toHaveAttribute("aria-current", "page");
  await navAfter.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(navAfter.getByRole("link", { name: "Today" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // The shell's quiet footer.
  await expect(
    page
      .getByRole("contentinfo")
      .getByText("Every value remains traceable to imported evidence."),
  ).toBeVisible();
});

test("almanac stored: the command palette still opens from the Almanac shell", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installAlmanacTodayFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/today");
  await page.getByRole("button", { name: "Open command palette" }).click();
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

for (const [route, name] of [
  ["/today", "today"],
  ["/overview", "overview"],
] as const) {
  for (const [width, mode] of [
    [1280, "light"],
    [390, "dark"],
  ] as const) {
    test(`almanac stored ${mode} ${width}px: ${name} renders inside the shell with no overflow`, async ({
      page,
    }) => {
      if (name === "today") await installAlmanacTodayFixtures(page);
      else await installPilotFixtures(page, "overview");
      await storeAlmanac(page);
      const height = 844;
      await page.setViewportSize({ width, height } satisfies ViewportSize);
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });

      await page.goto(route);

      const shell = page.locator('[data-shell="almanac"]');
      await expect(shell).toBeVisible();

      // The shell's nav is usable at this width: the primary entries are
      // visible and inside the viewport, and a group still opens.
      const nav = shell.getByRole("navigation", { name: "Primary navigation" });
      await expect(nav).toBeVisible();
      for (const label of ["Today", "Overview", "Domains"]) {
        const entry = nav
          .getByRole("link", { name: label })
          .or(nav.getByRole("button", { name: label }));
        await expect(entry).toBeVisible();
        const box = (await entry.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      if (width === 390) {
        const { trigger } = await openGroupPopover(page, "Domains", "Motion");
        await trigger.click();
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
      }

      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scroll,
        "the page does not overflow inline",
      ).toBeLessThanOrEqual(overflow.client);

      // The shell's own paint holds contrast (paper, ink, muted ink,
      // accent) alongside whatever the page composition renders.
      await expect
        .poll(
          async () =>
            (await page.evaluate(measureRenderedContrast, true)).textPairs
              .length,
        )
        .toBeGreaterThan(0);
      const measured = await page.evaluate(measureRenderedContrast, true);
      for (const pair of measured.textPairs) {
        expect(pair.ratio, pair.text).not.toBeNull();
        expect(pair.ratio!, pair.text).toBeGreaterThanOrEqual(pair.required);
      }

      await capture(page, `cockpit-shell-${name}-${width}-${mode}`);
    });
  }
}

test("with nothing stored, the cockpit renders Grapher's shell", async ({
  page,
}) => {
  await installAlmanacTodayFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/today");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  // Grapher's rail shell, and no Almanac frame anywhere.
  await expect(page.locator(".grapher-site")).toBeVisible();
  await expect(page.locator('[data-shell="almanac"]')).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();
});

test("with grapher stored, the cockpit renders Grapher's shell", async ({
  page,
}) => {
  await storeGrapher(page);
  await installPilotFixtures(page, "overview");
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/overview");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-site")).toBeVisible();
  await expect(page.locator('[data-shell="almanac"]')).toHaveCount(0);
});
