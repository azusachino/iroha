// The public archive is a public surface: it must not wear the cockpit's
// chrome, and its first load must not pull a cockpit route chunk.
import { expect, test } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { fakeSession, signedOut } from "./session";
import { useDesignLanguage } from "./design-language";

// This spec pins Grapher's public markup, which is no longer the default on
// the archive: store Grapher before every load (ADR 0014).
test.beforeEach(async ({ page }) => {
  await useDesignLanguage(page, "grapher");
});

// Built chunks are named after their route component (Expenses.css); in dev
// every cockpit module lives under the (cockpit) group. Either signals a leak.
const cockpitAsset = /\(cockpit\)|Expenses|Reports|Sleep|Today|Daily/;

test("the archive renders in its own shell and loads no cockpit chunk", async ({
  page,
}) => {
  const fixture = await installPilotFixtures(page, "public");
  const assets: string[] = [];
  page.on("response", (response) => {
    const url = response.url();
    if (/\.(?:css|js|svelte|ts)(?:[?#]|$)/.test(url)) assets.push(url);
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();

  await expect(page.getByText("PRIVATE WORKSPACE")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open command palette" }),
  ).toHaveCount(0);

  const headings = page.locator("h1");
  await expect(headings).toHaveCount(1);
  await expect(headings.locator("xpath=ancestor::a")).toHaveCount(0);

  // The owner's way in is present but costs the public load nothing: once in
  // the shell's bar, once again in the footer below the archive.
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

// The archive is a page of its own: no cockpit shell supplies the page gutter,
// so the public shell must. Without it the brand, the year select, the tabs and
// the panels run flush to the viewport edge, which is how v0.7.0-rc1 shipped.
for (const width of [1280, 390]) {
  test(`the archive keeps a page inset at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installPilotFixtures(page, "public");
    await page.goto("/");

    const targets = {
      title: page.getByRole("heading", { level: 1 }),
      tabs: page.getByRole("tablist", { name: "Archive sections" }),
      panel: page.getByRole("tabpanel").first(),
    };
    for (const [name, target] of Object.entries(targets)) {
      await expect(target, `${name} is on the page`).toBeVisible();
      const box = await target.boundingBox();
      expect(box, `${name} has a box`).not.toBeNull();
      if (!box) continue;
      expect(box.x, `${name} clears the left inset`).toBeGreaterThanOrEqual(12);
      expect(
        box.x + box.width,
        `${name} clears the right inset`,
      ).toBeLessThanOrEqual(width - 12);
    }

    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scroll,
      "the page does not overflow inline",
    ).toBeLessThanOrEqual(overflow.client);
  });
}

// The whole archive sits between the top of the page and the footer, so a
// footer-only Sign in link made the owner scroll to the end to log in on the
// live v0.7.0-rc6. The shell's bar keeps it in the first viewport as loaded, on
// the phone width and on the desktop width, and the footer keeps its own.
for (const width of [390, 1280]) {
  test(`the Sign in link is in the first viewport at ${width}px`, async ({
    page,
  }) => {
    const height = 800;
    await page.setViewportSize({ width, height });
    await installPilotFixtures(page, "public");
    await page.goto("/");

    const bar = page.getByRole("banner");
    await expect(bar.getByText("Miles & Margins")).toBeVisible();
    const signIn = bar.getByRole("link", { name: "Sign in" });
    await expect(signIn).toBeVisible();

    const box = await signIn.boundingBox();
    expect(box, "the Sign in link has a box").not.toBeNull();
    if (!box) return;
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(box.y, "the link is below the top edge").toBeGreaterThanOrEqual(0);
    expect(
      box.y + box.height,
      "the link is inside the first viewport without scrolling",
    ).toBeLessThanOrEqual(height);

    // Keep the footer's copy: the bar adds a way in, it does not remove one.
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/today");
  });
}

test("a cockpit URL still shows the auth gate when signed out", async ({
  page,
}) => {
  await fakeSession(page, signedOut);
  await page.goto("/today");

  await expect(
    page.getByRole("heading", { name: "Owner login required" }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("button", { name: "Sign in" }),
  ).toBeVisible();
});

test("a signed-in owner landing on / reaches the cockpit's Today", async ({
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

  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();

  // /showcase stays the public archive for the owner too.
  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Miles & Margins", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/showcase$/);
});
