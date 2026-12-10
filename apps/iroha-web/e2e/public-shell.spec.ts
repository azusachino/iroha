// The public archive is a public surface: it must not wear the cockpit's
// chrome, and its first load must not pull a cockpit route chunk.
import { expect, test } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { fakeSession, signedOut } from "./session";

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

  // The owner's way in is present but costs the public load nothing.
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/today",
  );

  const linked = await page
    .locator("link[rel=stylesheet], link[rel=modulepreload]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(
    [...assets, ...linked].filter((url) => url && cockpitAsset.test(url)),
  ).toEqual([]);
  expect(fixture.unknown).toEqual([]);
});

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
