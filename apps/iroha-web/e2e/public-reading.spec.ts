import { expect, test } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { installPilotFixtures } from "./pilot-fixtures";
import { inspectPilotCharts } from "./pilot-charts";
import { fakeSession } from "./session";
import { useDesignLanguage } from "./design-language";

// This spec pins Grapher's public markup, which is no longer the default on
// the archive: store Grapher before every load (ADR 0014).
test.beforeEach(async ({ page }) => {
  await useDesignLanguage(page, "grapher");
});

test("public reading section renders the sanitized book list", async ({
  page,
}) => {
  await installPilotFixtures(page, "public", "populated", {
    undated: { books: 2 },
  });
  // The undated books are their own part, as the server serves them: one
  // undated, one whose recorded date is not a calendar date.
  const undatedBooks = [
    {
      id: "media-synthetic-undated",
      title: "An Undated Book",
      authors: [],
      status: "completed",
    },
    {
      id: "media-synthetic-invalid-date",
      title: "A Book With an Invalid Date",
      authors: [],
      status: "completed",
      finished_at: "2026-02-31T00:00:00Z",
    },
  ];
  await page.route("**/public/v1/books*", (route) =>
    new URL(route.request().url()).searchParams.get("year") === "undated"
      ? route.fulfill({ json: undatedBooks })
      : route.fallback(),
  );
  await page.goto(PUBLIC_BASE_URL);

  await expect(
    page.getByRole("heading", { name: "Miles & Margins" }),
  ).toBeVisible();
  const run = page.getByRole("tab", { name: "Run" });
  const books = page.getByRole("tab", { name: "Books" });
  await expect(run).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Activities" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Reading", exact: true }),
  ).toHaveCount(0);
  await run.focus();
  await page.keyboard.press("ArrowRight");
  await expect(books).toBeFocused();
  await expect(books).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("heading", { name: "Reading", exact: true }),
  ).toBeVisible();

  const section = page.getByRole("region", { name: "Reading list" });
  await expect(section).toBeVisible();

  await expect(section.getByText("A life in books.")).toBeVisible();
  await expect(section.locator(".total strong")).toHaveText("6");
  await expect(section.getByText("A Winter Book")).toBeVisible();
  await expect(section.getByText("A Spring Book")).toBeVisible();
  await expect(section.getByText("2 books finished")).toBeVisible();
  await expect(
    section.getByRole("img", {
      name: /Books finished each month in 2026: January 1, February 0, March 1/,
    }),
  ).toBeVisible();

  await expect(
    section.getByRole("img", { name: /Books finished chart/ }),
  ).toBeVisible();
  await section
    .getByRole("combobox", { name: "Reading year" })
    .selectOption("2024");
  await expect(section.getByText("克拉拉与太阳")).toBeVisible();
  await expect(section.getByText("石黑一雄")).toBeVisible();
  await expect(section.getByText("A Winter Book")).toHaveCount(0);
  await section
    .getByRole("combobox", { name: "Reading year" })
    .selectOption("2025");
  await expect(section.getByText("New Year's Eve")).toBeVisible();
  await expect(
    section.getByRole("img", { name: /November 0, December 1/ }),
  ).toBeVisible();
  // A record with no usable date is not a year: the Year control offers
  // calendar years only, and the panel's own group holds the rest.
  await expect(
    section
      .getByRole("combobox", { name: "Reading year" })
      .locator("option", { hasText: "Date unavailable" }),
  ).toHaveCount(0);
  const undatedGroup = section.locator("details.undated-group");
  await expect(undatedGroup.locator("summary")).toHaveText(
    "Date unavailable (2)",
  );
  await undatedGroup.locator("summary").click();
  await expect(section.getByText("An Undated Book")).toBeVisible();
  await expect(section.getByText("A Book With an Invalid Date")).toBeVisible();
});

// The archive offers the years the server reports, so a spec that injects its
// own books has to inject the matching index. `year` stays a string here: the
// index is JSON, where a leading zero is not a number.
async function injectYearIndex(
  page: import("@playwright/test").Page,
  years: string[],
) {
  await page.route("**/public/v1/meta*", (route) =>
    route.fulfill({
      json: {
        generated_at: "2026-01-01T00:00:00Z",
        activity_count: 0,
        years: years
          .map((year) => ({
            year: Number(year),
            activities: 0,
            books: 1,
            anime: 0,
            games: 0,
            manga: 0,
          }))
          .sort((a, b) => b.year - a.year),
      },
    }),
  );
}

test("the reading trend covers a decade and shows empty years as zero", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await installPilotFixtures(page, "public");
  const years = Array.from({ length: 16 }, (_, index) => 2010 + index).filter(
    (year) => year !== 2018,
  );
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({
      json: years.map((year) => ({
        id: String(year),
        title: `Book ${year}`,
        authors: [],
        status: "completed",
        finished_at: `${year}-06-01`,
      })),
    }),
  );
  await injectYearIndex(page, years.map(String));
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  const section = page.getByRole("region", { name: "Reading list" });
  // The newest year the index reports is the year the archive opens on.
  await expect(
    section.getByRole("combobox", { name: "Reading year" }),
  ).toHaveValue("2025");
  await section.getByText("View chart data").click();
  const table = section.getByRole("table", {
    name: "Books finished by category",
  });
  await expect(table.getByRole("row", { name: "2016 1" })).toBeVisible();
  await expect(table.getByRole("row", { name: "2018 0" })).toBeVisible();
  // Recent ten years only: 2010 sits outside the default window.
  await expect(table.getByRole("row", { name: "2010 1" })).toHaveCount(0);
  await section
    .getByRole("combobox", { name: "Reading year" })
    .selectOption("2010");
  await expect(section.getByText("Book 2010")).toBeVisible();
  await expect(table.getByRole("row", { name: "2010 1" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("a distant year keeps the trend bounded", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({
      json: ["1900", "2025"].map((year) => ({
        id: year,
        title: `Book ${year}`,
        authors: [],
        status: "completed",
        finished_at: `${year}-06-01`,
      })),
    }),
  );
  await injectYearIndex(page, ["1900", "2025"]);
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  const section = page.getByRole("region", { name: "Reading list" });
  await section
    .getByRole("combobox", { name: "Reading year" })
    .selectOption("1900");
  await expect(section.getByText("Book 1900")).toBeVisible();
  await section.getByText("View chart data").click();
  const table = section.getByRole("table", {
    name: "Books finished by category",
  });
  await expect(table.getByRole("row", { name: "1900 1" })).toBeVisible();
  const chartWidth = await section
    .getByRole("img", { name: /Books finished chart/ })
    .evaluate((element) => element.getBoundingClientRect().width);
  expect(chartWidth).toBeLessThanOrEqual(550);
});

test("public reading section handles an empty book list", async ({ page }) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({
      json: [],
    }),
  );
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(page.getByText("No reading records yet.")).toBeVisible();
});

test("public reading section quiets itself when the part is unavailable", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.route("**/public/v1/books*", (route) =>
    route.fulfill({ status: 503, json: { error: "synthetic failure" } }),
  );
  await page.goto(PUBLIC_BASE_URL);

  await page.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByText("Reading list is temporarily unavailable."),
  ).toBeVisible();
  // Switching back preserves access to the activity archive.
  await page.getByRole("tab", { name: "Run" }).click();
  await expect(
    page.getByRole("heading", { name: "Activities", exact: true }),
  ).toBeVisible();
});

test("signed-in owners can open and navigate the public archive", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    username: "synthetic-owner",
    display_name: "Synthetic owner",
  });
  await page.goto("/overview");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("link", { name: "Public archive" }).click();
  await expect(page).toHaveURL(/\/showcase$/);
  await expect(
    page.getByRole("heading", { name: "Miles & Margins" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByRole("region", { name: "Reading list" }),
  ).toBeVisible();
  await page.goto("/showcase?activity=synthetic-2026");
  await page.getByRole("link", { name: "Back to archive" }).click();
  await expect(page).toHaveURL(/\/showcase$/);
  await expect(
    page.getByRole("heading", { name: "Miles & Margins" }),
  ).toBeVisible();
  // The signed-in owner's way in reads "Open cockpit"; the label, not the
  // href, is what this slice changed (e2e/public-signed-in.spec.ts).
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Open cockpit" }),
  ).toHaveAttribute("href", "/today");
});

test("public tabs fit and switch at a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await installPilotFixtures(page, "public");
  await page.goto(PUBLIC_BASE_URL);
  await page.getByRole("tab", { name: "Books" }).click();
  await expect(
    page.getByRole("region", { name: "Reading list" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.getByRole("tab", { name: "Run" }).click();
  await expect(page.getByRole("heading", { name: "Activities" })).toBeVisible();
});

test("public reading section stays empty-safe for signed-out visitors at the showcase address", async ({
  page,
}) => {
  await installPilotFixtures(page, "public", "empty");
  await page.goto("/showcase");

  await page.getByRole("tab", { name: "Books" }).click();
  await expect(page.getByText("No reading records yet.")).toBeVisible();
});
