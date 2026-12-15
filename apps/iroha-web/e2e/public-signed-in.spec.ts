// The public archive is session-free at first paint, but a signed-in owner
// landing on /showcase must not read "Sign in" as if the cockpit were closed:
// after the archive has rendered, one session request decides whether the
// shell's way in reads "Sign in" or "Open cockpit". The archive itself never
// waits on that answer, and the answer must cost no cockpit chunk.
import { expect, test } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { signedOut } from "./session";
import type { AuthSession } from "../src/lib/api";

// Same signal as public-shell.spec.ts: a cockpit asset on the public load is a leak.
const cockpitAsset = /\(cockpit\)|Expenses|Reports|Sleep|Today|Daily/;

const signedIn: AuthSession = {
  setup_required: false,
  authenticated: true,
  username: "synthetic-owner",
  display_name: "Synthetic owner",
};

// installPilotFixtures already answers the session as anonymous; a session
// mock registered after it wins the match.
function answerSession(
  page: import("@playwright/test").Page,
  session: AuthSession,
) {
  return page.route("**/api/v1/auth/session", (route) =>
    route.fulfill({ json: session }),
  );
}

async function expectSignInLinks(
  page: import("@playwright/test").Page,
  name: string,
) {
  for (const region of ["banner", "contentinfo"]) {
    const link = page
      .getByRole(region)
      .getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/today");
  }
}

test('a signed-in owner reads "Open cockpit" in the bar and the footer', async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await answerSession(page, signedIn);

  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();

  await expectSignInLinks(page, "Open cockpit");
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveCount(0);
});

test('an anonymous visitor reads "Sign in" in the bar and the footer', async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await answerSession(page, signedOut);

  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();

  await expectSignInLinks(page, "Sign in");
  await expect(page.getByRole("link", { name: "Open cockpit" })).toHaveCount(0);
});

test("a failing session answer keeps the anonymous default", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.route("**/api/v1/auth/session", (route) =>
    route.fulfill({ status: 500 }),
  );

  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();

  await expectSignInLinks(page, "Sign in");
});

test("the archive renders while the session answer is pending", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  // Held open on purpose: the layout must not wait on the session to show the archive.
  await page.route("**/api/v1/auth/session", () => {});

  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();

  await expectSignInLinks(page, "Sign in");
});

test("the public first load asks once for the session and loads no cockpit chunk", async ({
  page,
}) => {
  let sessionRequests = 0;
  await installPilotFixtures(page, "public");
  await page.route("**/api/v1/auth/session", (route) => {
    sessionRequests += 1;
    return route.fulfill({ json: signedIn });
  });
  const assets: string[] = [];
  page.on("response", (response) => {
    const url = response.url();
    if (/\.(?:css|js|svelte|ts)(?:[?#]|$)/.test(url)) assets.push(url);
  });

  await page.goto("/showcase");
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();
  await expectSignInLinks(page, "Open cockpit");

  expect(
    sessionRequests,
    "one session request after the archive has rendered",
  ).toBe(1);

  const linked = await page
    .locator("link[rel=stylesheet], link[rel=modulepreload]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(
    [...assets, ...linked].filter((url) => url && cockpitAsset.test(url)),
  ).toEqual([]);
});
