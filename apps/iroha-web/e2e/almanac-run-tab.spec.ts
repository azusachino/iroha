// The public Run tab under the stored Almanac language: the five stat tiles
// become a ruled row of serif figures whose values are the ones Grapher's
// tiles show for the same fixture, each chart panel sits under a small-caps
// ruled section label, every chart carries series data, a year switch
// through the Almanac year row redraws the figures, the cumulative chart and
// the monthly chart, the figures' number→unit gaps stay normal word spaces,
// nothing overflows at 390px, and rendered contrast holds
// in light and dark. The charts, heatmap, sport bars, route map and activity
// table are the same components with the same data; only the wrappers swap.
// Under the stored Grapher choice nothing changes; public-year-switch.spec.ts
// and the frame spec keep covering it. The Grapher passes below opt in
// explicitly, because nothing stored no longer means Grapher on the archive
// (ADR 0014).
// Fixtures and helpers live in almanac-run-fixtures.ts.
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { inspectPilotCharts } from "./pilot-charts";
import { installPilotFixtures } from "./pilot-fixtures";
import { measureRenderedContrast } from "./rendered-contrast";
import { useDesignLanguage } from "./design-language";
import {
  cardBorder,
  figureFor,
  installPerYearArchive,
  measureNumberUnitGap,
  positiveValues,
  runStatLabels,
  runYearDistance,
  sectionLabels,
  storeAlmanac,
  tileFor,
} from "./almanac-run-fixtures";

// When E2E_SHOTS_DIR is set, the capture tests write the two Almanac run
// shots there instead of skipping capture; nothing runs without it.
const shotsDir = process.env.E2E_SHOTS_DIR;

test("run tab figures show the values Grapher's tiles show for the same fixture", async ({
  page,
}) => {
  await installPilotFixtures(page, "public");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  // Grapher first: the tiles the tab has always shown.
  await useDesignLanguage(page, "grapher");
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();
  const grapherValues: string[] = [];
  for (const label of runStatLabels) {
    const tile = tileFor(page, label);
    await expect(tile).toBeVisible();
    const value = tile.locator(".stat-value");
    await expect(value).toBeVisible();
    grapherValues.push(await value.innerText());
  }

  // The same fixture with Almanac stored: the ruled figures must carry the
  // same values, in the same order.
  await storeAlmanac(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const almanacPanel = page.getByRole("tabpanel", { name: "Run" });
  await expect(almanacPanel).toBeVisible();
  const statRow = almanacPanel.getByRole("region", {
    name: "Running in numbers",
  });
  await expect(statRow).toBeVisible();
  for (const [index, label] of runStatLabels.entries()) {
    const figure = figureFor(statRow, label);
    await expect(figure).toBeVisible();
    await expect(figure).toHaveText(grapherValues[index]);
  }
});

test("run tab charts carry series data under the ruled sections", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole("heading", {
      name: "Cumulative distance — 2026",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", {
      name: "Monthly observations — 2026",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    panel.getByRole("img", {
      name: "Cumulative distance for 2026",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    panel.getByRole("img", { name: "Monthly distance for 2026", exact: true }),
  ).toBeVisible();

  // The plot carries its series data, not an empty option: read both charts
  // through ECharts' public API, as chart-lifecycle's helpers do.
  await expect
    .poll(async () => {
      const inspection = await page.evaluate(inspectPilotCharts);
      if (!inspection.verified) return [];
      return inspection.charts
        .filter((chart) =>
          [
            "Cumulative distance for 2026",
            "Monthly distance for 2026",
          ].includes(chart.label ?? ""),
        )
        .map((chart) =>
          chart.series.some((series) => positiveValues(series.data).length > 0),
        );
    })
    .toEqual([true, true]);
});

test("the Almanac year row redraws the figures, the cumulative chart and the monthly chart", async ({
  page,
}) => {
  const { requests } = await installPerYearArchive(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  // Grapher pass first; opt in (ADR 0014).
  await useDesignLanguage(page, "grapher");
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();

  // Grapher pass: what each year's tiles show, read live per year.
  const grapherValues: Record<string, string[]> = {};
  for (const year of ["2026", "2025", "2024"]) {
    await page.getByLabel("Archive year").selectOption(year);
    const values: string[] = [];
    for (const label of runStatLabels) {
      const tile = tileFor(page, label);
      await expect(tile).toBeVisible();
      const value = tile.locator(".stat-value");
      await expect(value).toBeVisible();
      values.push(await value.innerText());
    }
    grapherValues[year] = values;
  }

  // Almanac pass: the year row's buttons switch the year, and the figures,
  // the cumulative chart and the monthly chart all redraw for that year.
  await storeAlmanac(page);
  await page.goto(PUBLIC_BASE_URL);
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  const almanacPanel = page.getByRole("tabpanel", { name: "Run" });
  const yearRow = page.getByRole("group", { name: "Archive year" });
  await expect(yearRow).toBeVisible();
  for (const year of ["2025", "2024", "2026"]) {
    await yearRow.getByRole("button", { name: year }).click();
    await expect(yearRow.getByRole("button", { name: year })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    for (const [index, label] of runStatLabels.entries()) {
      const figure = figureFor(almanacPanel, label);
      await expect(figure).toBeVisible();
      await expect(figure).toHaveText(grapherValues[year][index]);
    }

    // One heading per year-bearing panel, and it names the switched-to
    // year: the ruled label is the panel's only heading after the switch.
    for (const prefix of [
      "Cumulative distance",
      "Monthly observations",
      "Activities by sport",
    ]) {
      const heading = almanacPanel.getByRole("heading", {
        name: `${prefix} — ${year}`,
        exact: true,
      });
      await expect(heading).toBeVisible();
      await expect(heading).toHaveCount(1);
    }
    if (year === "2024") {
      for (const prefix of [
        "Cumulative distance",
        "Monthly observations",
        "Activities by sport",
      ]) {
        await expect(
          almanacPanel.getByRole("heading", {
            name: `${prefix} — 2025`,
            exact: true,
          }),
        ).toHaveCount(0);
      }
    }

    const cumulativeLabel = `Cumulative distance for ${year}`;
    await expect(
      page.getByRole("img", { name: cumulativeLabel, exact: true }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const inspection = await page.evaluate(inspectPilotCharts);
        return inspection.verified
          ? inspection.charts
              .find((chart) => chart.label === cumulativeLabel)
              ?.series.map((series) => ({
                year: series.name,
                august: series.data?.[7],
              }))
          : [];
      })
      .toEqual([{ year, august: runYearDistance(year) }]);

    const monthlyLabel = `Monthly distance for ${year}`;
    await expect(
      page.getByRole("img", { name: monthlyLabel, exact: true }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const inspection = await page.evaluate(inspectPilotCharts);
        if (!inspection.verified) return [];
        const chart = inspection.charts.find(
          (candidate) => candidate.label === monthlyLabel,
        );
        return chart?.series.flatMap((series) => positiveValues(series.data));
      })
      .toEqual([runYearDistance(year)]);
  }
  expect(requests).toContain("/public/v1/activities?year=2025");
  expect(requests).toContain("/public/v1/activities?year=2024");
});

test("each of the six panels is one ruled label with no bordered card", async ({
  page,
}) => {
  // The per-year archive (not the empty pilot routes) so the routes panel
  // renders its city cards: the year's fixture maps runs in Berlin.
  await installPerYearArchive(page);
  await storeAlmanac(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();

  // Exactly one heading per panel, and it is the ruled label: small caps,
  // not the large sans heading the components draw under Grapher.
  for (const label of sectionLabels) {
    const heading = panel.getByRole("heading", { name: label, exact: true });
    await expect(heading).toHaveCount(1);
    await expect(heading).toBeVisible();
    const look = await heading.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        transform: style.textTransform,
        spacing: parseFloat(style.letterSpacing),
        fontSize: parseFloat(style.fontSize),
      };
    });
    expect(look.transform, `${label} reads as the ruled small-caps label`).toBe(
      "uppercase",
    );
    // The ruled label spaces its caps at 0.18em (the browser reports the
    // resolved pixel value).
    expect(
      look.spacing,
      `${label} is letter-spaced like the ruled label`,
    ).toBeCloseTo(look.fontSize * 0.18, 1);
  }

  // No bordered card: none of the six panels' content sits inside Grapher's
  // PanelFrame card — the nearest section around each panel's content draws
  // no border (the heatmap's grid, both charts, a sport row, a city card
  // and the records region).
  const heatmap = panel.getByRole("img", {
    name: /^Activity history, last 365 days/,
  });
  await expect(heatmap).toBeVisible();
  expect(await cardBorder(heatmap)).toBe("0px");
  const cumulative = panel.getByRole("img", {
    name: "Cumulative distance for 2026",
    exact: true,
  });
  await expect(cumulative).toBeVisible();
  expect(await cardBorder(cumulative)).toBe("0px");
  const monthly = panel.getByRole("img", {
    name: "Monthly distance for 2026",
    exact: true,
  });
  await expect(monthly).toBeVisible();
  expect(await cardBorder(monthly)).toBe("0px");
  const bySport = panel.getByRole("region", {
    name: "Activities by sport — 2026",
    exact: true,
  });
  await expect(bySport).toBeVisible();
  const sportRow = bySport.getByRole("button", { name: /Run/ }).first();
  await expect(sportRow).toBeVisible();
  expect(await cardBorder(sportRow)).toBe("0px");
  const cityCard = panel.getByRole("button", { name: /Berlin/ }).first();
  await expect(cityCard).toBeVisible();
  expect(await cardBorder(cityCard)).toBe("0px");
  const records = panel.getByRole("region", {
    name: "Public activity records — horizontally scrollable",
  });
  await expect(records).toBeVisible();
  expect(await cardBorder(records)).toBe("0px");
});

test("every run figure renders on one line at 1280 and 390", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();

  // The five ruled figures fit their columns at both widths: one line each
  // (height within 1.3 line heights) and never clipped by the row's
  // `nowrap`.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const statRow = panel.getByRole("region", { name: "Running in numbers" });
    await expect(statRow).toBeVisible();
    for (const label of runStatLabels) {
      const value = figureFor(panel, label);
      await expect(value).toBeVisible();
      const fit = await value.evaluate((el) => {
        const style = getComputedStyle(el);
        const lineHeight =
          parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.05;
        const rect = el.getBoundingClientRect();
        return {
          lines: rect.height / lineHeight,
          clipped: el.scrollWidth > el.clientWidth + 1,
        };
      });
      expect(
        fit.lines,
        `${label} renders on one line at ${width}`,
      ).toBeLessThanOrEqual(1.3);
      expect(fit.clipped, `${label} is not clipped at ${width}`).toBe(false);
    }
  }
});

test("a figure's number and unit keep a normal word space", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();

  // Tabular figures align the digits, but they must not swallow the word
  // between the number and its unit: measured from the rendered ranges, the
  // space in "12.50 km" stays a normal word space (≤ 0.35em of the figure's
  // font size) at both widths, not Lora's 0.60em tabular space.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const figure = figureFor(panel, "Running distance");
    await expect(figure).toBeVisible();
    const gap = await figure.evaluate(measureNumberUnitGap);
    expect(gap, "the Distance figure carries a number and its unit").not.toBe(
      null,
    );
    expect(
      gap!.text,
      "the figure reads 12.50 km with no stray whitespace",
    ).toBe("12.50 km");
    expect(gap!.gap, "the measured space has width").toBeGreaterThan(0);
    expect(
      gap!.ratio,
      `the number→unit space in "${gap!.text}" is ${gap!.gap}px / ${gap!.fontSize}px = ${gap!.ratio.toFixed(2)}em at ${width}`,
    ).toBeLessThanOrEqual(0.35);
  }
});

test("run tab at 390px dark: the ruled figures wrap, nothing overflows", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(PUBLIC_BASE_URL);
  const panel = page.getByRole("tabpanel", { name: "Run" });
  await expect(panel).toBeVisible();
  const statRow = panel.getByRole("region", { name: "Running in numbers" });
  await expect(statRow).toBeVisible();
  const distanceFigure = figureFor(panel, "Running distance");
  await expect(distanceFigure).toBeVisible();

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scroll,
    "the page does not overflow inline",
  ).toBeLessThanOrEqual(overflow.client);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: `${shotsDir}/run-390-dark.png`,
      fullPage: true,
    });
  }
});

test("run tab under Almanac: rendered contrast in light and dark", async ({
  page,
}) => {
  await storeAlmanac(page);
  await installPilotFixtures(page, "public");
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    // A reload per mode, so the text renders from the mode's own palette.
    await page.goto(PUBLIC_BASE_URL);
    const panel = page.getByRole("tabpanel", { name: "Run" });
    await expect(panel).toBeVisible();
    const statRow = panel.getByRole("region", { name: "Running in numbers" });
    await expect(statRow).toBeVisible();
    await expect(
      panel.getByRole("heading", {
        name: "Cumulative distance — 2026",
        exact: true,
      }),
    ).toBeVisible();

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

    if (mode === "light" && shotsDir) {
      mkdirSync(shotsDir, { recursive: true });
      await page.screenshot({
        path: `${shotsDir}/run-1280-light.png`,
        fullPage: true,
      });
    }
  }
});
