// The cockpit colour sweep: with `almanac` stored, at 390px dark, no
// cockpit page may paint Grapher's navy border (--border, rgb(36, 48, 71))
// or its slate muted text (--text-muted, rgb(148, 163, 184)). The cockpit
// reads on the Almanac tokens, so a Grapher-coloured border or muted line
// anywhere is a page the shell-scoped colour block has not reached yet.
//
// Round 1 keeps each page's own root remap (as the lanes left it), so
// measured Grapher-coloured residue remains on every page: at minimum the
// layout ear's `small.brand-version`, plus each page's own host chrome
// (Overview's ArchiveTotals tile and RouteFootprint, Reports' page head and
// period toolbar, Library detail's back link) and, on the four routes still
// rendered as Grapher compositions (/expenses, /to-go, /manual, /admin),
// the compositions themselves. This spec pins that residue exactly:
//
//   - a new offender (not in the page's allowlist) fails the suite at once,
//     so round 1's consolidation cannot leak new Grapher paint;
//   - when slice 65's shell-scoped colour block lands, the measured
//     residue disappears, the "residue missing" assertion goes red, and
//     round 2 replaces each allowlist with the strict zero-offender
//     assertion this file documents in SWEEP_GOAL below.
import { expect, test, type Page, type ViewportSize } from "@playwright/test";
import { installAlmanacTodayFixtures } from "./almanac-today-fixtures";
import { installExpensesFixtures } from "./expenses-fixtures";
import { installLibraryFixtures } from "./library-fixtures";
import { installMotionFixtures } from "./motion-fixtures";
import { installNightFixtures } from "./night-fixtures";
import { installPatternsFixtures } from "./patterns-fixtures";
import { installPilotFixtures } from "./pilot-fixtures";
import { installReportsFixtures } from "./reports-fixtures";
import { installTogoFixtures } from "./togo-fixtures";
import { fakeSession } from "./session";
import { useDesignLanguage } from "./design-language";

// Grapher's dark-mode generic tokens (app.css): the navy hairline and the
// slate muted ink the sweep hunts for, in Chromium's computed rgb() form.
const GRAPHER_BORDER_DARK = "rgb(36, 48, 71)";
const GRAPHER_MUTED_DARK = "rgb(148, 163, 184)";

// The strict round-2 shape, kept here so the conversion is mechanical:
//   expect(await scanForGrapherColours(page)).toEqual([]);
// Every case below asserts, until then: no offender outside the page's
// measured allowlist, and at least one offender inside it (so a landed
// shell scope cannot pass silently — the case goes red and is converted).

/** Every painted element carrying a Grapher navy border or a slate muted
 * text node, described as `tag.semantic-classes` (svelte's scoped hash
 * classes stripped, so descriptions survive unrelated edits), capped so a
 * broken page floods neither the assertion nor the report. */
function scanForGrapherColours(page: Page) {
  return page.evaluate(
    ([navy, slate]) => {
      const describe = (el: Element) => {
        const raw = el.className?.baseVal ?? el.className ?? "";
        const cls = String(raw)
          .split(/\s+/)
          .filter((c) => c && !c.startsWith("svelte-"))
          .slice(0, 2)
          .join(".");
        return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""}`;
      };
      const offenders: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("body *")) {
        if (el.getClientRects().length === 0) continue;
        const cs = getComputedStyle(el);
        for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
          const width = parseFloat(
            cs.getPropertyValue(`border-${side.toLowerCase()}-width`),
          );
          const style = cs.getPropertyValue(
            `border-${side.toLowerCase()}-style`,
          );
          if (style === "none" || !Number.isFinite(width) || width === 0)
            continue;
          if (cs.getPropertyValue(`border-${side.toLowerCase()}-color`) === navy)
            offenders.push(`navy border on ${describe(el)}`);
        }
        const hasDirectText = Array.from(el.childNodes).some(
          (node) =>
            node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        );
        if (hasDirectText && cs.color === slate)
          offenders.push(`slate text in ${describe(el)}`);
      }
      return [...new Set(offenders)].slice(0, 40);
    },
    [GRAPHER_BORDER_DARK, GRAPHER_MUTED_DARK] as const,
  );
}

async function openAlmanac(page: Page, route: string) {
  await useDesignLanguage(page, "almanac");
  await page.setViewportSize({
    width: 390,
    height: 844,
  } satisfies ViewportSize);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(route);
  await expect(page.locator('[data-shell="almanac"]')).toBeVisible();
}

/** The residue pins: nothing new on the page, and yesterday's Grapher
 * paint still exactly where it was measured. */
async function expectResidue(
  page: Page,
  route: string,
  allowlist: readonly string[],
) {
  const offenders = await scanForGrapherColours(page);
  const fresh = offenders.filter((offender) => !allowlist.includes(offender));
  expect(
    fresh,
    `new Grapher-coloured paint on ${route}: the composition's own remap ` +
      `or (round 2) the shell-scoped colour block must cover it`,
  ).toEqual([]);
  expect(
    offenders,
    `the measured residue on ${route} is gone — slice 65's shell-scoped ` +
      `colour block landed: delete this allowlist and assert zero offenders`,
  ).not.toEqual([]);
}

// The layout ear's version line paints Grapher's muted slate on every
// cockpit page today; only the shell-scoped block (round 2) re-voices it.
const EAR_VERSION = ["slate text in small.brand-version"];

test("almanac 390 dark: /today carries only the measured Grapher residue", async ({
  page,
}) => {
  await installAlmanacTodayFixtures(page);
  await openAlmanac(page, "/today");
  await expect(page.locator("section.almanac-today")).toBeVisible();
  await expectResidue(page, "/today", EAR_VERSION);
});

test("almanac 390 dark: /overview carries only the measured Grapher residue", async ({
  page,
}) => {
  await installPilotFixtures(page, "overview");
  await openAlmanac(page, "/overview");
  await expect(
    page.locator('[data-composition="almanac-dashboard"]'),
  ).toBeVisible();
  await expectResidue(page, "/overview", [
    ...EAR_VERSION,
    "navy border on section.archive-totals.tile",
    "slate text in span",
    "navy border on a",
    "slate text in p.empty-note",
  ]);
});

test("almanac 390 dark: /patterns carries only the measured Grapher residue", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await openAlmanac(page, "/patterns");
  await expectResidue(page, "/patterns", [
    ...EAR_VERSION,
    "navy border on section.period-toolbar",
    "slate text in span.select-label",
    "navy border on select",
    "navy border on button.period-refresh-btn",
    "slate text in span",
    "slate text in p.empty-note",
    "navy border on th",
    "navy border on td",
  ]);
});

test("almanac 390 dark: /motion carries only the measured Grapher residue", async ({
  page,
}) => {
  await installMotionFixtures(page);
  await openAlmanac(page, "/motion");
  await expect(
    page.locator('[data-composition="almanac-activities"]'),
  ).toBeVisible();
  await expectResidue(page, "/motion", EAR_VERSION);
});

// The detail routes get their own compact fixtures (the suite's per-spec
// convention): one routeless indoor run, one sleep session, one media item.
const indoorId = "00000000-0000-4000-8000-00000000a001";
const libraryId = "00000000-0000-4000-8000-000000000003";
const sessionId = "synthetic-2026-08";

function indoorDetailRoutes(id: string): Record<string, unknown> {
  const minutes = [
    "2026-12-11T06:01:00Z",
    "2026-12-11T06:02:00Z",
    "2026-12-11T06:03:00Z",
    "2026-12-11T06:04:00Z",
    "2026-12-11T06:05:00Z",
    "2026-12-11T06:06:00Z",
  ];
  return {
    [`/api/v1/activities/${id}`]: {
      id,
      title: "Synthetic treadmill run",
      sport_type: "run",
      started_at: "2026-12-11T06:00:00Z",
      ended_at: "2026-12-11T06:06:30Z",
      timezone: "Asia/Tokyo",
      distance_m: 4200,
      duration_s: 390,
      moving_time_s: 372,
      avg_hr: 155,
      max_hr: 165,
      source_kind: "apple_health",
      first_raw_file_id: "synthetic-raw",
      created_at: "2026-12-11T07:00:00Z",
      updated_at: "2026-12-11T07:00:00Z",
    },
    [`/api/v1/activities/${id}/route`]: [],
    [`/api/v1/activities/${id}/laps`]: [],
    [`/api/v1/activities/${id}/samplings`]: [
      ...minutes.map((ts, index) => ({
        id: `distance-${ts}`,
        sampling_type: "distance",
        ts,
        value: 0.7,
        unit: "km",
      })),
      ...minutes.map((ts, index) => ({
        id: `heart_rate-${ts}`,
        sampling_type: "heart_rate",
        ts,
        value: 142 + index * 5,
        unit: "count/min",
      })),
    ],
  };
}

test("almanac 390 dark: /motion/<id> carries only the measured Grapher residue", async ({
  page,
}) => {
  const payloads = indoorDetailRoutes(indoorId);
  await installMotionFixtures(page);
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!(path in payloads))
      return route.fallback(); // the list fixtures answer first-party reads
    return route.fulfill({ json: payloads[path] });
  });
  await openAlmanac(page, `/motion/${indoorId}`);
  await expect(
    page.locator('[data-composition="almanac-activity-detail"]'),
  ).toBeVisible();
  await expectResidue(page, "/motion/<id>", EAR_VERSION);
});

test("almanac 390 dark: /night carries only the measured Grapher residue", async ({
  page,
}) => {
  await installNightFixtures(page);
  await openAlmanac(page, "/night");
  await expect(
    page.locator('[data-composition="almanac-sleep"]'),
  ).toBeVisible();
  await expectResidue(page, "/night", EAR_VERSION);
});

test("almanac 390 dark: /night/<id> carries only the measured Grapher residue", async ({
  page,
}) => {
  await installNightFixtures(page);
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/v1/sleep/${sessionId}`)
      return route.fulfill({
        json: {
          id: sessionId,
          wake_date: "2026-08-14",
          started_at: "2026-08-13T22:00:00Z",
          ended_at: "2026-08-14T06:00:00Z",
          time_in_bed_s: 28800,
          asleep_s: 25200,
          efficiency: 0.875,
          is_main_sleep: true,
          core_s: 18000,
          deep_s: 3600,
          rem_s: 3600,
          awake_s: 3600,
          unspecified_s: 0,
          source: "synthetic",
          first_raw_file_id: "synthetic-raw",
          created_at: "2026-10-01T12:00:00Z",
          updated_at: "2026-10-01T12:00:00Z",
        },
      });
    if (path === `/api/v1/sleep/${sessionId}/segments`)
      return route.fulfill({
        json: [
          {
            id: "seg-1",
            stage: "core",
            started_at: "2026-08-13T22:00:00Z",
            ended_at: "2026-08-14T01:00:00Z",
            seq: 0,
          },
          {
            id: "seg-2",
            stage: "deep",
            started_at: "2026-08-14T01:00:00Z",
            ended_at: "2026-08-14T02:00:00Z",
            seq: 1,
          },
          {
            id: "seg-3",
            stage: "rem",
            started_at: "2026-08-14T02:00:00Z",
            ended_at: "2026-08-14T03:00:00Z",
            seq: 2,
          },
        ],
      });
    return route.fallback();
  });
  await openAlmanac(page, `/night/${sessionId}`);
  await expect(page.locator(".sleep-detail-shell")).toBeVisible();
  await expectResidue(page, "/night/<id>", EAR_VERSION);
});

test("almanac 390 dark: /library carries only the measured Grapher residue", async ({
  page,
}) => {
  await installLibraryFixtures(page);
  await openAlmanac(page, "/library");
  await expect(
    page.locator('[data-composition="almanac-media"]'),
  ).toBeVisible();
  await expectResidue(page, "/library", EAR_VERSION);
});

test("almanac 390 dark: /library/<id> carries only the measured Grapher residue", async ({
  page,
}) => {
  await installLibraryFixtures(page);
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/v1/media/${libraryId}`)
      return route.fulfill({
        json: {
          item: {
            id: libraryId,
            title: "Synthetic anime",
            media_type: "anime_season",
            item_role: "standalone",
            status: "completed",
            rating: 8,
            completed_on: "2026-08-14",
            last_update_at: "2026-09-15T12:00:00Z",
          },
          work: {
            id: "work-1",
            work_kind: "anime",
            primary_title: "Synthetic anime",
            original_title: "Synthetic anime",
            original_language: "ja",
            description: "A synthetic work for the colour sweep.",
          },
          progress: {
            status: "completed",
            unit: "episodes",
            position: 12,
            total: 12,
            progress_percent: 100,
            completed_on: "2026-08-14",
            last_update_at: "2026-09-15T12:00:00Z",
            play_count: 12,
          },
          creators: [],
          relations: [],
          events: [],
          updates: [],
        },
      });
    return route.fallback();
  });
  await openAlmanac(page, `/library/${libraryId}`);
  await expect(
    page.locator('[data-composition="almanac-media-detail"]'),
  ).toBeVisible();
  await expectResidue(page, "/library/<id>", [
    ...EAR_VERSION,
    "slate text in a.back-link",
  ]);
});

test("almanac 390 dark: /reports carries only the measured Grapher residue", async ({
  page,
}) => {
  await installReportsFixtures(page);
  await openAlmanac(page, "/reports?date=2026-08");
  await expect(
    page.locator('[data-composition="almanac-reports"]'),
  ).toBeVisible();
  await expectResidue(page, "/reports", [
    ...EAR_VERSION,
    "navy border on header.page-head",
    "slate text in p.intro",
    "navy border on section.period-toolbar",
    "slate text in span.select-label",
    "navy border on select",
    "navy border on button.period-refresh-btn",
    "slate text in span",
    "slate text in p.scope-statement",
    "slate text in p.generated",
    "navy border on section.report-comparison",
    "slate text in p.description",
    "slate text in span.period-range",
    "slate text in p.coverage-note",
    "navy border on article",
    "slate text in span",
    "slate text in summary",
    "navy border on th",
    "slate text in th",
    "navy border on td",
    "slate text in p.delta",
  ]);
});

// Round-1 residue: these four routes still render Grapher's compositions on
// the Almanac surface, so Grapher's navy and slate are expected there. The
// assertion is deliberately "at least one offender": when slice 65's shell-
// scoped colour block lands, these cases go red and round 2 replaces them
// with the strict zero-offender assertion documented at the top.
test("almanac 390 dark: /expenses still paints Grapher's colours (slice 65 pending)", async ({
  page,
}) => {
  await installExpensesFixtures(page);
  await openAlmanac(page, "/expenses");
  await expect(page.locator("#expenses-title")).toBeVisible();
  const offenders = await scanForGrapherColours(page);
  expect(
    offenders,
    "slice 65 landed: flip this case to expect no offenders",
  ).not.toEqual([]);
});

test("almanac 390 dark: /to-go still paints Grapher's colours (slice 65 pending)", async ({
  page,
}) => {
  await installTogoFixtures(page);
  await openAlmanac(page, "/to-go");
  await expect(page.getByLabel("New task")).toBeVisible();
  const offenders = await scanForGrapherColours(page);
  expect(
    offenders,
    "slice 65 landed: flip this case to expect no offenders",
  ).not.toEqual([]);
});

test("almanac 390 dark: /manual still paints Grapher's colours (slice 65 pending)", async ({
  page,
}) => {
  await fakeSession(page, { setup_required: false, authenticated: true });
  await openAlmanac(page, "/manual");
  await expect(
    page.getByRole("heading", { name: "How to read your world." }),
  ).toBeVisible();
  const offenders = await scanForGrapherColours(page);
  expect(
    offenders,
    "slice 65 landed: flip this case to expect no offenders",
  ).not.toEqual([]);
});

test("almanac 390 dark: /admin still paints Grapher's colours (slice 65 pending)", async ({
  page,
}) => {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Synthetic unavailable Admin read" },
    }),
  );
  await fakeSession(page, { setup_required: false, authenticated: true });
  await openAlmanac(page, "/admin?tab=imports");
  await expect(
    page.getByRole("heading", { name: "Admin", exact: true }),
  ).toBeVisible();
  const offenders = await scanForGrapherColours(page);
  expect(
    offenders,
    "slice 65 landed: flip this case to expect no offenders",
  ).not.toEqual([]);
});
