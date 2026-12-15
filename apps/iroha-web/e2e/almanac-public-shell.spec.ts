// The public archive under the stored Almanac language: the shell is the
// Almanac masthead (kicker, serif nameplate, double rule), the content
// column, and a quiet footer — with Sign in still in the first viewport —
// while the first load still pulls no cockpit chunk. With nothing stored,
// Grapher's shell renders as before.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";

const SITE_NAME = "Miles & Margins";

// Built chunks are named after their route component (Expenses.css); in dev
// every cockpit module lives under the (cockpit) group. Either signals a leak.
const cockpitAsset = /\(cockpit\)|Expenses|Reports|Sleep|Today|Daily/;

// When E2E_SHOTS_DIR is set, the two capture tests write their full-page
// screenshots there instead of only attaching them on failure, so a review
// can see the archive under Almanac without rerunning the suite by hand.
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

test("almanac stored: the archive opens in the Almanac shell and loads no cockpit chunk", async ({
  page,
}) => {
  await storeAlmanac(page);
  const fixture = await installPilotFixtures(page, "public");
  const assets: string[] = [];
  page.on("response", (response) => {
    const url = response.url();
    if (/\.(?:css|js|svelte|ts)(?:[?#]|$)/.test(url)) assets.push(url);
  });

  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const banner = page.getByRole("banner");
  await expect(
    banner.getByText("Public archive", { exact: true }),
  ).toBeVisible();
  await expect(banner.getByText(SITE_NAME)).toBeVisible();

  // The owner's way in is present twice, as in Grapher's shell: the ear above
  // the masthead and the footer's own copy.
  const signInLinks = page.getByRole("link", { name: "Sign in" });
  await expect(signInLinks).toHaveCount(2);
  for (const link of await signInLinks.all()) {
    await expect(link).toHaveAttribute("href", "/today");
  }

  const linked = await page
    .locator("link[rel=stylesheet], link[rel=modulepreload]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(
    [...assets, ...linked].filter((url) => url && cockpitAsset.test(url)),
  ).toEqual([]);
  expect(fixture.unknown).toEqual([]);
});

for (const width of [1280, 390]) {
  for (const mode of ["light", "dark"] as const) {
    test(`almanac stored ${mode} ${width}px: masthead, first-viewport Sign in, no overflow, text contrast`, async ({
      page,
    }) => {
      const height = 800;
      await page.setViewportSize({ width, height } satisfies ViewportSize);
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await storeAlmanac(page);
      const fixture = await installPilotFixtures(page, "public");

      await page.goto("/");

      const banner = page.getByRole("banner");
      await expect(
        banner.getByText("Public archive", { exact: true }),
      ).toBeVisible();
      await expect(banner.getByText(SITE_NAME)).toBeVisible();

      // The ear's Sign in link sits in the first viewport as loaded.
      const signIn = banner.getByRole("link", { name: "Sign in" });
      await expect(signIn).toBeVisible();
      const box = await signIn.boundingBox();
      expect(box, "the Sign in link has a box").not.toBeNull();
      if (box) {
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        expect(box.y, "the link is below the top edge").toBeGreaterThanOrEqual(
          0,
        );
        expect(
          box.y + box.height,
          "the link is inside the first viewport without scrolling",
        ).toBeLessThanOrEqual(height);
      }

      // The footer keeps its own copy of the link.
      await expect(
        page.getByRole("contentinfo").getByRole("link", { name: "Sign in" }),
      ).toHaveAttribute("href", "/today");

      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scroll,
        "the page does not overflow inline",
      ).toBeLessThanOrEqual(overflow.client);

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

      await capture(page, `almanac-${width}-${mode}`);

      expect(fixture.unknown).toEqual([]);
    });
  }
}

test("with nothing stored, Grapher's public top bar renders as before", async ({
  page,
}) => {
  const fixture = await installPilotFixtures(page, "public");

  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  // Grapher's one-line bar: site name and Sign in, no Almanac nameplate.
  const banner = page.getByRole("banner");
  await expect(banner.getByText(SITE_NAME)).toBeVisible();
  await expect(banner.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Public archive", { exact: true })).toHaveCount(
    0,
  );

  const signInLinks = page.getByRole("link", { name: "Sign in" });
  await expect(signInLinks).toHaveCount(2);
  expect(fixture.unknown).toEqual([]);
});
