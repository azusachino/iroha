// The cockpit Reports route follows the stored design language. With
// `almanac` stored, /reports renders the Almanac monthly ledger — the
// `data-composition="almanac-reports"` hook, the ruled heading and figures
// row over the shared `reportView` derivation, the same provenance chrome
// (MetricPanel chart/table toggle, ReportCoverage, ReportComparison above
// the composition) and the audit receipt — with no Grapher tile classes and
// no horizontal overflow at 390px. The period controls the host owns keep
// driving the observed month under both languages. With nothing stored the
// Grapher composition renders unchanged. When E2E_SHOTS_DIR is set the
// almanac cases write their full-page shots there; when E2E_PARITY_OUT is
// set the Grapher case writes the route's DOM signature there, so the base
// and head runs can be diffed for the Grapher-parity proof. Mode and
// viewport are set before the first load, like the cockpit-shell spec, so
// token transitions never run under a measurement.
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installReportsFixtures } from "./reports-fixtures";
import { useDesignLanguage } from "./design-language";
import { measureRenderedContrast } from "./rendered-contrast";

const shotsDir = process.env.E2E_SHOTS_DIR;
const parityOut = process.env.E2E_PARITY_OUT;

async function openReports(
  page: Page,
  language: "almanac" | undefined,
  view: { width: number; mode: "light" | "dark" },
  opts: { rich?: boolean } = {},
) {
  if (language) await useDesignLanguage(page, language);
  await installReportsFixtures(page, opts);
  await page.setViewportSize({
    width: view.width,
    height: view.width === 390 ? 844 : 900,
  } satisfies ViewportSize);
  await page.emulateMedia({
    colorScheme: view.mode,
    reducedMotion: "reduce",
  });
  await page.goto("/reports?date=2026-08");
  await expect(
    page.getByText("Observed: 2026-08", { exact: true }),
  ).toBeVisible();
}

async function expectNoInlineOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);
}

async function expectRenderedContrastHolds(page: Page) {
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
}

test("almanac stored at 1280 light: Reports renders the Almanac ledger, and the period and panel controls work", async ({
  page,
}) => {
  await openReports(page, "almanac", { width: 1280, mode: "light" });

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const composition = page.locator('[data-composition="almanac-reports"]');
  await expect(composition).toBeVisible();

  // No Grapher tile anywhere: the composition root, its heading band and
  // the tile grids are all Almanac's.
  for (const tile of [
    ".grapher-reports",
    ".grapher-heading",
    ".grapher-primary",
    ".grapher-grid",
  ]) {
    await expect(page.locator(tile)).toHaveCount(0);
  }

  // The ruled heading carries the same accessible name Grapher's does.
  await expect(
    composition.getByRole("heading", {
      name: "Compare the canonical signals.",
      exact: true,
    }),
  ).toBeVisible();

  // The host-owned comparison stays, and the ledger's opening figures row
  // shows the month's one observed domain with what the rest are missing.
  await expect(page.locator(".report-comparison .period-range")).toContainText(
    "2026-08",
  );
  const figuresRegion = page.getByRole("region", {
    name: "The month in figures — August 2026",
    exact: true,
  });
  await expect(figuresRegion).toBeVisible();
  await expect(
    figuresRegion.getByText("Movement", { exact: true }),
  ).toBeVisible();
  await expect(figuresRegion.locator(".stat-value")).toHaveText("8");
  await expect(figuresRegion.locator(".stat-context")).toHaveText("km");
  await expect(
    figuresRegion.getByText(
      "No canonical records: Daily health, Expenses, Sleep, Media",
      { exact: true },
    ),
  ).toBeVisible();

  // Coverage, the panel chrome and the audit receipt are all present.
  await expect(
    page.getByText("Canonical coverage", { exact: true }),
  ).toBeVisible();
  const panel = page.locator('[data-metric="movement.distance_m"]');
  await expect(panel).toBeVisible();
  const tableToggle = panel.getByRole("button", { name: "Table" });
  await tableToggle.click();
  await expect(tableToggle).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("table")).toContainText("Running");
  await panel.getByRole("button", { name: "Chart" }).click();

  const receipt = page.getByRole("region", {
    name: "Audit receipt",
    exact: true,
  });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByText("1 rows", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Exact evidence", exact: true }),
  ).toContainText("8 km");

  // The host's period control drives the observed month through the
  // Almanac composition: September's report is the 9 km month.
  await page
    .getByRole("combobox", { name: "Filter by month" })
    .selectOption("9");
  await expect(
    page.getByText("Observed: 2026-09", { exact: true }),
  ).toBeVisible();
  // The ruled figures row follows the observed month it names.
  const septemberRegion = page.getByRole("region", {
    name: "The month in figures — September 2026",
    exact: true,
  });
  await expect(septemberRegion.locator(".stat-value")).toHaveText("9");
  await expect(
    page.getByRole("region", { name: "Exact evidence", exact: true }),
  ).toContainText("9 km");

  await expectRenderedContrastHolds(page);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/reports-almanac-1280-light.png`,
      fullPage: true,
    });
  }
});

test("almanac stored at 390 dark: the ledger folds with no horizontal overflow", async ({
  page,
}) => {
  await openReports(page, "almanac", { width: 390, mode: "dark" });

  const composition = page.locator('[data-composition="almanac-reports"]');
  await expect(composition).toBeVisible();
  await expect(
    composition.getByRole("heading", {
      name: "Compare the canonical signals.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".grapher-reports")).toHaveCount(0);

  await expectNoInlineOverflow(page);
  await expectRenderedContrastHolds(page);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/reports-almanac-390-dark.png`,
      fullPage: true,
    });
  }
});

test("almanac stored at 390 dark: the rich ledger resolves no Grapher colour inside the composition", async ({
  page,
}) => {
  await openReports(
    page,
    "almanac",
    { width: 390, mode: "dark" },
    {
      rich: true,
    },
  );

  const composition = page.locator('[data-composition="almanac-reports"]');
  await expect(composition).toBeVisible();

  // The rich ledger really rendered: the four-figure summary the verifier
  // measured, with the currency total as the longest value.
  const figuresRegion = page.getByRole("region", {
    name: "The month in figures — August 2026",
    exact: true,
  });
  await expect(figuresRegion.locator(".stat-value")).toHaveCount(4);
  await expect(
    figuresRegion.getByText("¥1,234,567", { exact: true }),
  ).toBeVisible();

  // Fix round 2, finding 1: the shared report chrome (ReportCoverage,
  // ReportMetricCard, MetricPanel, ReportReceipt) styles itself with the
  // generic app tokens, which under Almanac resolved to Grapher navy
  // #243047 borders and Grapher slate #94a3b8 text. The composition remaps
  // them onto the Almanac paper and ink, so no element inside it computes
  // either colour — counted over painted borders and computed text colour.
  const offenders = await composition.evaluate((root) => {
    const navy = "rgb(36, 48, 71)";
    const slate = "rgb(148, 163, 184)";
    const offenders: string[] = [];
    const elements = [root, ...root.querySelectorAll<HTMLElement>("*")];
    for (const el of elements) {
      const style = getComputedStyle(el);
      const borderNavy = (["top", "right", "bottom", "left"] as const).some(
        (side) =>
          parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
          style.getPropertyValue(`border-${side}-color`) === navy,
      );
      const textSlate = style.color === slate;
      if (borderNavy || textSlate)
        offenders.push(
          `${el.tagName.toLowerCase()}${el.getAttribute("class") ? `.${el.getAttribute("class")}` : ""}`,
        );
    }
    return offenders;
  });
  expect(
    offenders,
    "no Grapher navy borders or slate text inside the composition",
  ).toEqual([]);

  await expectNoInlineOverflow(page);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/reports-almanac-390-dark-rich.png`,
      fullPage: true,
    });
  }
});

test("almanac stored at 390 dark: every rich-ledger figure fits its own box", async ({
  page,
}) => {
  await openReports(
    page,
    "almanac",
    { width: 390, mode: "dark" },
    {
      rich: true,
    },
  );

  const composition = page.locator('[data-composition="almanac-reports"]');
  await expect(composition).toBeVisible();
  const figuresRegion = page.getByRole("region", {
    name: "The month in figures — August 2026",
    exact: true,
  });
  await expect(figuresRegion.locator(".stat-value")).toHaveCount(4);
  await expect(
    figuresRegion.getByText("¥1,234,567", { exact: true }),
  ).toBeVisible();

  // Fix round 2, finding 2: with four long values a figure used to overflow
  // its ruled cell (scrollWidth 182 vs clientWidth 154) and the row its own
  // box. Every value and the row itself must fit at the phone fold.
  const overflows = await composition.evaluate((root) => {
    const overflows: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(
      ".stat-value, .stat-row",
    )) {
      if (el.scrollWidth > el.clientWidth)
        overflows.push(
          `.${el.getAttribute("class")}: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`,
        );
    }
    return overflows;
  });
  expect(overflows, "every figure and the row fit their boxes").toEqual([]);

  await expectNoInlineOverflow(page);
});

test("with grapher stored, Reports renders Grapher's composition unchanged", async ({
  page,
}) => {
  await useDesignLanguage(page, "grapher");
  await openReports(page, undefined, { width: 1280, mode: "light" });

  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "grapher",
  );
  await expect(page.locator(".grapher-reports")).toBeVisible();
  await expect(
    page.locator(".grapher-reports").getByRole("heading", {
      name: "Compare the canonical signals.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.locator('[data-composition="almanac-reports"]'),
  ).toHaveCount(0);

  // The Grapher-parity measurement: the whole route's rendered DOM at one
  // state, with svelte's per-component scope hashes normalised away (they
  // hash component content, which the registry wiring legitimately
  // touches) and echarts' random instance ids, so base and head dumps are
  // comparable.
  if (parityOut) {
    const html = await page.evaluate(() => {
      const main = document.querySelector("main");
      return (main?.innerHTML ?? "")
        .replace(/svelte-[a-z0-9]+/g, "svelte-x")
        .replace(/ data-vite-dev-id="[^"]*"/g, "")
        .replace(/ _echarts_instance_="[^"]*"/g, "");
    });
    writeFileSync(parityOut, JSON.stringify({ url: page.url(), html }));
  }
});
