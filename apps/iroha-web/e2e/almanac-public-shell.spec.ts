// The public archive under the stored Almanac language: the shell is the
// Almanac masthead (kicker, serif nameplate, double rule), the content
// column, and a quiet footer — with Sign in still in the first viewport —
// while the first load still pulls no cockpit chunk. With nothing stored the
// archive still opens in Almanac: it is the public archive's default (ADR
// 0014), and the last test pins the cockpit's Grapher default beside it.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";
import { fakeSession } from "./session";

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

// The public archive resolves every Almanac token exactly as at base
// 8dbbb055: these routes render the document-scope values (no cockpit shell
// and no [data-almanac-surface] portal is mounted here), so any value
// changed in a document-scope block repaints the whole archive. This pins
// the light-mode muted ink to the base value on both public routes, token
// and painted caption; the cockpit's darker wash-safe muted ink lives only
// in the shell and portal scopes, never in the document blocks.
test("almanac stored light: the public archive keeps the base muted ink", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await storeAlmanac(page);
  const fixture = await installPilotFixtures(page, "public");

  for (const [route, caption] of [
    ["/", "p.kicker"],
    ["/showcase", "p.scope"],
  ] as const) {
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute(
      "data-language",
      "almanac",
    );

    // In dev the shared-package stylesheet lands after `load`, so poll the
    // token until it resolves.
    await expect
      .poll(
        async () =>
          await page.evaluate(() =>
            getComputedStyle(document.documentElement)
              .getPropertyValue("--almanac-ink-muted")
              .trim()
              .toLowerCase(),
          ),
      )
      .toBe("#6b655a");

    // A real muted caption paints the base value, not just the token.
    await expect(page.locator(caption)).toHaveCSS("color", "rgb(107, 101, 90)");
  }
  expect(fixture.unknown).toEqual([]);
});

// The default proof for the public archive (ADR 0014): nothing stored, the
// first-paint script itself picks Almanac on `/` and `/showcase` — the
// masthead's kicker and nameplate are Almanac's, not Grapher's bar — while a
// signed-in owner's `/today` keeps Grapher, which owns every cockpit route.
test("with nothing stored, the archive opens in the Almanac shell by default", async ({
  page,
}) => {
  const fixture = await installPilotFixtures(page, "public");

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
  expect(fixture.unknown).toEqual([]);
});

test("with nothing stored, /showcase opens in the Almanac shell by default", async ({
  page,
}) => {
  const fixture = await installPilotFixtures(page, "public");

  await page.goto("/showcase");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const banner = page.getByRole("banner");
  await expect(
    banner.getByText("Public archive", { exact: true }),
  ).toBeVisible();
  await expect(banner.getByText(SITE_NAME)).toBeVisible();
  expect(fixture.unknown).toEqual([]);
});

test("with nothing stored, a signed-in owner's /today keeps Grapher by default", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    username: "synthetic-owner",
    display_name: "Synthetic owner",
  });
  await page.route("**/api/v1/briefing**", (route) =>
    route.fulfill({ json: { sections: [] } }),
  );
  await page.route("**/api/v1/tasks**", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/daily/dates**", (route) =>
    route.fulfill({ json: [] }),
  );

  await page.goto("/today");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  // The cockpit's Grapher shell: Almanac is a preview owning no cockpit
  // routes, so Today renders the primary navigation as before.
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();
});
