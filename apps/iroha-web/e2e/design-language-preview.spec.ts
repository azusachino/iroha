// The design-language preview survives first paint: the inline script in
// app.html keeps a stored choice that names a known id, drops an unknown one,
// and applies the route's own default when nothing is stored — Almanac on the
// public archive routes, Grapher everywhere else (ADR 0014). Specs run signed
// out, so `/` renders the public archive inside its default language's shell —
// the proof that a language owning no renderers still paints a working page.
import { expect, test, type Page } from "@playwright/test";
import { fakeSession, signedOut } from "./session";

const ROUTE = "/";

async function fakePublicEndpoints(page: Page) {
  return Promise.all([
    page.route("**/api/v1/auth/session", (route) =>
      route.fulfill({ json: signedOut }),
    ),
    page.route("**/public/v1/summary*", (route) =>
      route.fulfill({
        json: {
          totals: {
            activity_count: 0,
            distance_m: 0,
            duration_s: 0,
            elevation_gain_m: 0,
          },
          by_year: [],
        },
      }),
    ),
    page.route("**/public/v1/activities*", (route) =>
      route.fulfill({ json: [] }),
    ),
    page.route("**/public/v1/books*", (route) => route.fulfill({ json: [] })),
    page.route("**/public/v1/meta*", (route) =>
      route.fulfill({ json: { generated_at: "2026-11-01T00:00:00Z" } }),
    ),
    page.route("**/public/v1/routes*", (route) =>
      route.fulfill({ json: { type: "FeatureCollection", features: [] } }),
    ),
  ]);
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("a stored almanac choice survives first paint and the page renders", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
  await fakePublicEndpoints(page);
  const errors = collectErrors(page);

  await page.goto(ROUTE);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  // The shell is the stored language's own: the preview owns no renderers,
  // so the page paints the archive inside the Almanac shell without errors.
  await expect(page.getByRole("main")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an unknown stored choice is removed and the page ends on the route's default", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "retired-thing");
  });
  await fakePublicEndpoints(page);

  await page.goto(ROUTE);

  // `/` is a public archive route, so the route's default is Almanac.
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const stored = await page.evaluate(() =>
    localStorage.getItem("iroha-design-language"),
  );
  expect(stored).toBeNull();
});

test("with nothing stored the public archive defaults to almanac", async ({
  page,
}) => {
  await fakePublicEndpoints(page);
  const errors = collectErrors(page);

  await page.goto(ROUTE);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  // Almanac owns no renderers, so the page still paints the archive —
  // inside the Almanac shell — without errors.
  await expect(page.getByRole("main")).toBeVisible();
  expect(errors).toEqual([]);
});

test("with nothing stored a cockpit route defaults to grapher", async ({
  page,
}) => {
  await fakeSession(page, signedOut);

  await page.goto("/today");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(
    page.getByRole("heading", { name: "Owner login required" }),
  ).toBeVisible();
});
