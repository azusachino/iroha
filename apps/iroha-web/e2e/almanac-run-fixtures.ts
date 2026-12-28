// Fixtures and helpers for almanac-run-tab.spec.ts: the per-year public run
// archive the tab renders under the stored Almanac language (mirroring
// public-year-switch.spec.ts's fixture, with the Almanac year row's buttons
// in place of Grapher's year select), the locators the spec reads the stat
// tiles and the ruled figures through, and the labels the six sections show.
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";

export function storeAlmanac(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
}

// The five stat figures, in both languages' reading order.
export const runStatLabels = [
  "Running distance",
  "Activities",
  "Running count",
  "Moving time",
  "Elapsed time",
] as const;

// The six section labels the tab shows: the heatmap's, the three ruled
// sections' — the year-bearing ones carry the selected year so the panel
// has exactly one heading that follows a switch — and the routes and table
// headings. The pilot fixture's latest year is 2026.
export const sectionLabels = [
  "Activity history",
  "Cumulative distance — 2026",
  "Monthly observations — 2026",
  "Activities by sport — 2026",
  "Routes & cities",
  "Activities",
] as const;

/** The border width of the nearest section ancestor around a panel's
 * content: `0px` when the content sits on bare paper, `1px` when a Grapher
 * PanelFrame card still wraps it. */
export function cardBorder(content: Locator) {
  return content.evaluate((el) => {
    const section = el.closest("section");
    return section ? getComputedStyle(section).borderTopWidth : "0px";
  });
}

// One run panel's figure for one label, read off its serif value. The
// label matches case-sensitively on a word boundary: the paragraph's text
// also carries the figure's value and context, and the muted notes contain
// lowercase words like "activities" that a case-insensitive substring would
// match.
export function figureFor(panel: Locator, label: string) {
  return panel
    .locator("p.stat")
    .filter({ hasText: new RegExp(`\\b${label}\\b`) })
    .locator(".stat-value");
}

/** The rendered width of the space between a figure's number and its unit,
 * measured from the DOM ranges over one `.stat-value` element: the value's
 * exact text, the gap's pixel width, the figure's font size and their ratio
 * in em. Returns null when the value carries no number→unit pair (a
 * digits-only count has no gap to measure). */
export function measureNumberUnitGap(
  el: HTMLElement,
): { text: string; gap: number; fontSize: number; ratio: number } | null {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
  }
  const text = nodes.map((node) => node.data).join("");
  const match = /\d\s+\D/.exec(text);
  if (!match) return null;
  const locate = (offset: number) => {
    for (const node of nodes) {
      if (offset <= node.data.length) return { node, offset };
      offset -= node.data.length;
    }
    throw new Error("offset outside the figure's text");
  };
  const start = locate(match.index + 1);
  const end = locate(match.index + match[0].length - 1);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  const gap = range.getBoundingClientRect().width;
  const fontSize = parseFloat(getComputedStyle(el).fontSize);
  return { text, gap, fontSize, ratio: gap / fontSize };
}

// One Grapher stat tile for one label, read off its value line.
export function tileFor(page: Page, label: string) {
  return page
    .locator(".stat-tile")
    .filter({ hasText: new RegExp(`\\b${label}\\b`) });
}

// The per-year archive below mirrors public-year-switch.spec.ts: the pilot
// fixture answers every year with one multi-year payload, which would hide a
// year switch that never replaces the tab's data.
const instant = "2026-08-14T12:00:00Z";
const years: Record<
  string,
  { distances: number[]; city: string; origin: [number, number] }
> = {
  "2026": { distances: [10000, 2500], city: "Berlin", origin: [13.4, 52.52] },
  "2025": {
    distances: [3000, 3000, 2000],
    city: "Tokyo",
    origin: [139.7, 35.68],
  },
  "2024": { distances: [5000], city: "Paris", origin: [2.35, 48.86] },
};
const newestFirst = Object.keys(years).sort((a, b) => Number(b) - Number(a));

/** The year's total distance in metres: the figure and both charts' value. */
export function runYearDistance(year: string) {
  return years[year].distances.reduce((sum, distance) => sum + distance, 0);
}

function activitiesFor(year: string) {
  return (years[year]?.distances ?? []).map((distance, index) => ({
    id: `switch-${year}-${index}`,
    sport_type: "run",
    title: `Synthetic run ${year} #${index + 1}`,
    started_at: `${year}-08-14T12:00:00Z`,
    timezone: "UTC",
    distance_m: distance,
    duration_s: 600 * (index + 1),
  }));
}

function summaryFor(year: string) {
  const rows = activitiesFor(year);
  const totals = {
    activity_count: rows.length,
    distance_m: runYearDistance(year),
    distance_known_count: rows.length,
    distance_unknown_count: 0,
    duration_s: rows.reduce((sum, row) => sum + row.duration_s, 0),
    elevation_gain_m: 0,
  };
  return {
    totals,
    by_year: [{ ...totals, key: year }],
    by_month: [{ ...totals, key: `${year}-08` }],
    by_sport: [{ ...totals, key: "run" }],
  };
}

function routesFor(year: string) {
  const [lon, lat] = years[year]?.origin ?? [0, 0];
  return {
    type: "FeatureCollection",
    features: (years[year]?.distances ?? []).map((_, index) => ({
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [
          [lon, lat],
          [lon + 0.01, lat + 0.01],
        ],
      },
      properties: {
        activity_id: `switch-${year}-${index}`,
        sport_type: "run",
        year,
        city: years[year]?.city ?? "Unknown",
        location_status: "resolved",
      },
    })),
  };
}

const meta = {
  generated_at: instant,
  activity_count: newestFirst.length,
  years: newestFirst.map((year) => ({
    year: Number(year),
    activities: years[year].distances.length,
    books: 0,
    anime: 0,
    games: 0,
    manga: 0,
  })),
  undated: { books: 0, anime: 0, games: 0, manga: 0 },
};

/** Route the per-year run archive; returns the request log the spec checks. */
export async function installPerYearArchive(page: Page) {
  await installPilotFixtures(page, "public");
  const requests: string[] = [];
  await page.route("**/public/v1/**", (route: Route) => {
    const url = new URL(route.request().url());
    const year = url.searchParams.get("year") ?? "";
    const part = url.pathname.split("/").pop()!;
    requests.push(`${url.pathname}?year=${year}`);
    const parts: Record<string, unknown> = {
      summary: summaryFor(year),
      activities: activitiesFor(year),
      meta,
      routes: routesFor(year),
      books: [],
      anime: [],
      games: [],
      manga: [],
    };
    if (!(part in parts)) return route.fallback();
    return route.fulfill({ json: parts[part] });
  });
  await page.route("**/tile.openstreetmap.org/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  return { requests };
}

/** A chart series' positive values, whatever shape ECharts' points take. */
export function positiveValues(data: unknown[] | undefined) {
  return (data ?? [])
    .map((point) =>
      typeof point === "number"
        ? point
        : typeof point === "object" && point !== null
          ? (point as { value?: unknown }).value
          : null,
    )
    .filter((value): value is number => typeof value === "number" && value > 0);
}
