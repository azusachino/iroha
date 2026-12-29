// Slice 65: the cockpit's Expenses page under the stored Almanac language,
// and the three web-local pages (to-go, manual, admin) reading on the
// Almanac shell. With `almanac` stored, /expenses renders the Almanac
// Expenses composition — the paper-and-ink broadsheet with the
// `data-composition="almanac-expenses"` hook (once for the spending half,
// once for the ledger), the same figures, filters, chart views and ruled
// sections with the same accessible names Grapher's page has, no Grapher
// composition or tile class anywhere, and no horizontal overflow at 390px.
// The three web-local pages have no registry composition; under almanac
// they read on the broadsheet through the shared tokens only, which this
// spec proves with a rendered-contrast check (body text ≥ 4.5:1) and a
// no-overflow check at both widths. With nothing stored the page renders
// Grapher's composition unchanged. Fixtures live in expenses-fixtures.ts
// and togo-fixtures.ts.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { storeAlmanac } from "./almanac-run-fixtures";
import { installExpensesFixtures } from "./expenses-fixtures";
import { installTogoFixtures } from "./togo-fixtures";
import { fakeSession } from "./session";
import { measureRenderedContrast } from "./rendered-contrast";
import { useDesignLanguage } from "./design-language";

// When E2E_SHOTS_DIR is set, the capture tests write their full-page
// screenshots there, so a review can see the Almanac pages without
// rerunning the suite by hand.
const shotsDir = process.env.E2E_SHOTS_DIR;

function capture(page: Page, name: string) {
  return shotsDir
    ? page.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true })
    : Promise.resolve();
}

// The three web-local pages: no composition of their own, but every word
// must sit on the broadsheet's own paint under almanac.
const localPages = [
  { route: "/to-go", name: "to-go", install: installTogoFixtures },
  {
    route: "/manual",
    name: "manual",
    install: (page: Page) =>
      fakeSession(page, {
        setup_required: false,
        authenticated: true,
        username: "synthetic-owner",
        display_name: "Synthetic owner",
      }),
  },
  {
    route: "/admin",
    name: "admin",
    install: (page: Page) =>
      fakeSession(page, {
        setup_required: false,
        authenticated: true,
        username: "synthetic-owner",
        display_name: "Synthetic owner",
      }),
  },
] as const;

test("almanac stored: /expenses renders the Almanac composition with working controls", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installExpensesFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/expenses?date=2026-08");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );

  // The page renders the composition once per half: spending, ledger. No
  // Grapher composition and no Grapher tile class anywhere.
  const composition = page.locator('[data-composition="almanac-expenses"]');
  await expect(composition).toHaveCount(2);
  await expect(page.locator(".grapher-expenses")).toHaveCount(0);
  await expect(page.locator(".stat-tile")).toHaveCount(0);
  await expect(page.locator(".panel-frame")).toHaveCount(1); // the shared ledger's card, on paper

  // The currency band: the ruled section with Grapher's heading, the
  // primary figure, and the empty-currency note — in the August scope only
  // JPY carries money, and the note names the rest instead of summing
  // across currencies.
  const spending = composition.first();
  await expect(spending.getByText("Spending summary")).toBeVisible();
  await expect(spending.getByText("Period spend · JPY")).toBeVisible();
  await expect(
    spending.getByText("3 currencies empty: USD, EUR, GBP"),
  ).toBeVisible();
  await expect(spending.getByText("Observed period: 2026-08")).toBeVisible();

  // The filters keep Grapher's names and narrow both halves: selecting EUR
  // re-states the band in EUR, and the August ledger honestly has no EUR
  // record in scope — the empty state, not an invented row.
  await page.getByLabel("Currency", { exact: true }).selectOption("EUR");
  await expect(spending.getByText("Period spend · EUR")).toBeVisible();
  await expect(
    page.getByText("No canonical expenses match these filters.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Currency", { exact: true }).selectOption("");
  await expect(
    page.getByRole("button", { name: /Synthetic august/ }),
  ).toBeVisible();
  const categoryFilter = page.getByLabel("Category", { exact: true });
  await expect(categoryFilter).toBeVisible();
  await categoryFilter.selectOption("housing");
  await expect(
    page.getByText("No canonical expenses match these filters.", {
      exact: true,
    }),
  ).toBeVisible();
  await categoryFilter.selectOption("");

  // The chart view band: Grapher's group of named views, and the table
  // view states the exact daily rows.
  const views = spending.getByRole("group", {
    name: "Spending charts view",
  });
  await expect(views.getByRole("button", { name: "Chart" })).toBeVisible();
  await expect(views.getByRole("button", { name: "CSV" })).toBeVisible();
  await views.getByRole("button", { name: "Table" }).click();
  await expect(views.getByRole("button", { name: "Table" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(spending.getByRole("table").first()).toBeVisible();
  await views.getByRole("button", { name: "Chart" }).click();
  await expect(views.getByRole("button", { name: "Chart" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // The period control keeps its scope title and moves the month.
  await expect(
    page.getByRole("region", { name: "Expense period" }),
  ).toBeVisible();

  // The ruled sections name the series with their currency.
  await expect(spending.getByText("Daily spend · JPY")).toBeVisible();
  await expect(spending.getByText("Spend by category · JPY")).toBeVisible();

  // The year scope keeps working end to end: pick 2026, then "All months"
  // (the month selector's lifetime-within-year option), and the band
  // re-states itself with the other 2026 currencies — USD observed, the
  // rest named empty. The date= URL parameter carries the year scope.
  await page.getByLabel("Filter by year").selectOption("2026");
  await page.getByLabel("Filter by month").selectOption("");
  await expect(page).toHaveURL(/date=2026(?=&|$)/);
  await expect(
    spending.getByText("Observed period: 2026", { exact: true }),
  ).toBeVisible();
  await expect(spending.getByText("Period spend · JPY")).toBeVisible();
  await expect(
    spending.locator(".stat-row").getByText("USD", { exact: true }),
  ).toBeVisible();
  await expect(
    spending.getByText("2 currencies empty: EUR, GBP"),
  ).toBeVisible();

  // The ledger half: the shared records card with the same names, and a
  // row opens its detail with its delete action.
  const ledger = composition.nth(1);
  await expect(ledger.getByText("Browse entries")).toBeVisible();
  await expect(
    ledger.getByRole("button", { name: "Export CSV" }),
  ).toBeVisible();
  await ledger.getByRole("button", { name: /Synthetic september/ }).click();
  await expect(ledger.getByRole("button", { name: "Delete" })).toBeVisible();
});

for (const [width, mode] of [
  [1280, "light"],
  [390, "dark"],
] as const) {
  test(`almanac stored ${mode} ${width}px: /expenses holds the broadsheet with no overflow`, async ({
    page,
  }) => {
    await storeAlmanac(page);
    await installExpensesFixtures(page);
    const height = 844;
    await page.setViewportSize({ width, height } satisfies ViewportSize);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });

    await page.goto("/expenses");

    const composition = page.locator('[data-composition="almanac-expenses"]');
    await expect(composition).toHaveCount(2);
    await expect(page.locator(".grapher-expenses")).toHaveCount(0);

    // Both scroll widths: the body's scrollWidth can exceed the document
    // element's, and Playwright's fullPage capture follows the wider one.
    const overflow = await page.evaluate(() => ({
      scroll: Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ),
      client: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scroll,
      "the page does not overflow inline",
    ).toBeLessThanOrEqual(overflow.client);

    // Every rendered word sits on bounded paint and holds contrast —
    // body text at 4.5:1, large figures at 3:1.
    await expect
      .poll(
        async () =>
          (await page.evaluate(measureRenderedContrast, true)).textPairs.length,
      )
      .toBeGreaterThan(0);
    const measured = await page.evaluate(measureRenderedContrast, true);
    for (const pair of measured.textPairs) {
      expect(pair.ratio, pair.text).not.toBeNull();
      expect(pair.ratio!, pair.text).toBeGreaterThanOrEqual(pair.required);
    }

    await capture(page, `expenses-${width}-${mode}`);
  });
}

// The verifier's overflow fixture: year scope with two observed currencies
// at the phone width, where the band folds to two ruled columns. A figure
// overflowing its own box does not widen the page, so the document-level
// no-overflow check cannot see it — each band figure must fit its box
// (scrollWidth <= clientWidth) instead.
test("almanac stored 390px dark: the year-scope band figures fit their ruled columns", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installExpensesFixtures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

  await page.goto("/expenses?date=2026");

  const composition = page.locator('[data-composition="almanac-expenses"]');
  await expect(composition).toHaveCount(2);
  await expect(
    composition.first().locator(".stat-row").getByText("USD", { exact: true }),
  ).toBeVisible();

  const figures = composition.first().locator(".stat-value");
  const count = await figures.count();
  expect(count, "the two-currency band renders its figures").toBeGreaterThan(0);
  for (let index = 0; index < count; index++) {
    const box = await figures.nth(index).evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      text: el.textContent?.trim() ?? "",
    }));
    expect(
      box.scroll,
      `"${box.text}" overflows its figure box`,
    ).toBeLessThanOrEqual(box.client);
  }

  await capture(page, "expenses-390-dark-year-band");
});

for (const { route, name, install } of localPages) {
  for (const [width, mode] of [
    [1280, "light"],
    [390, "dark"],
  ] as const) {
    test(`almanac stored ${mode} ${width}px: ${name} reads on the broadsheet with no overflow`, async ({
      page,
    }) => {
      await install(page);
      await storeAlmanac(page);
      const height = 844;
      await page.setViewportSize({ width, height } satisfies ViewportSize);
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });

      await page.goto(route);

      // The page has no registry composition, but it sits in the Almanac
      // shell and carries no Grapher tile class.
      await expect(page.locator('[data-shell="almanac"]')).toBeVisible();
      await expect(page.locator(".stat-tile")).toHaveCount(0);
      await expect(
        page.locator('[data-composition="almanac-expenses"]'),
      ).toHaveCount(0);

      const overflow = await page.evaluate(() => ({
        scroll: Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth,
        ),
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

      await capture(page, `${name}-${width}-${mode}`);
    });
  }
}

test("with grapher stored, /expenses renders Grapher's composition", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await installExpensesFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  await page.goto("/expenses?date=2026-08");

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-expenses").first()).toBeVisible();
  await expect(
    page.locator('[data-composition="almanac-expenses"]'),
  ).toHaveCount(0);

  // The Grapher side of the parity measure: the same full-page capture at
  // base and head must hold the same pixels.
  await capture(page, "expenses-grapher-nothing-stored");
});
