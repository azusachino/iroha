// The design-language preview survives first paint: the inline script in
// app.html keeps a stored choice that names a known id, drops an unknown one,
// and defaults to Grapher when nothing is stored. Specs run signed out, so
// `/` renders the public archive inside Grapher's public shell — the proof
// that a language owning no renderers still paints a working page.
import { expect, test, type Page } from "@playwright/test";
import { signedOut } from "./session";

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
  // Grapher's own components still render: the preview owns none, so the
  // page paints the archive inside Grapher's public shell without errors.
  await expect(page.getByRole("main")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an unknown stored choice is removed and the page ends on grapher", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "retired-thing");
  });
  await fakePublicEndpoints(page);

  await page.goto(ROUTE);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  const stored = await page.evaluate(() =>
    localStorage.getItem("iroha-design-language"),
  );
  expect(stored).toBeNull();
});

test("with nothing stored the page defaults to grapher", async ({ page }) => {
  await fakePublicEndpoints(page);

  await page.goto(ROUTE);

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
});
