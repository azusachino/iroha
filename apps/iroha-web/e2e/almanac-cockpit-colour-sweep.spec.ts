// The cockpit colour sweep: with `almanac` stored, at 390px dark, no
// cockpit page may paint Grapher's navy border (--border, rgb(36, 48, 71))
// or its slate muted text (--text-muted, rgb(148, 163, 184)). The whole
// cockpit — every composition, every page's own chrome, the shell ear and
// the command palette/auth dialog portals — reads on the Almanac tokens
// through the shell-scoped colour block (`[data-shell="almanac"]` and the
// `data-almanac-surface` portals), so a Grapher-coloured border or muted
// line anywhere is a leak this sweep fails.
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
          if (
            cs.getPropertyValue(`border-${side.toLowerCase()}-color`) === navy
          )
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

async function expectNoGrapherPaint(page: Page, route: string) {
  const offenders = await scanForGrapherColours(page);
  expect(
    offenders,
    `Grapher-coloured paint on ${route}: a border or muted text the ` +
      `shell-scoped colour block does not reach — cover it there, never ` +
      `with a page-local token remap`,
  ).toEqual([]);
}

test("almanac 390 dark: /today paints no Grapher border or muted text", async ({
  page,
}) => {
  await installAlmanacTodayFixtures(page);
  await openAlmanac(page, "/today");
  await expect(page.locator("section.almanac-today")).toBeVisible();
  await expectNoGrapherPaint(page, "/today");
});

test("almanac 390 dark: /overview paints no Grapher border or muted text", async ({
  page,
}) => {
  await installPilotFixtures(page, "overview");
  await openAlmanac(page, "/overview");
  await expect(
    page.locator('[data-composition="almanac-dashboard"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/overview");
});

test("almanac 390 dark: /patterns paints no Grapher border or muted text", async ({
  page,
}) => {
  await installPatternsFixtures(page);
  await openAlmanac(page, "/patterns");
  await expect(
    page.locator('[data-composition="almanac-daily"]').first(),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/patterns");
});

test("almanac 390 dark: /motion paints no Grapher border or muted text", async ({
  page,
}) => {
  await installMotionFixtures(page);
  await openAlmanac(page, "/motion");
  await expect(
    page.locator('[data-composition="almanac-activities"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/motion");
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

test("almanac 390 dark: /motion/<id> paints no Grapher border or muted text", async ({
  page,
}) => {
  const payloads = indoorDetailRoutes(indoorId);
  await installMotionFixtures(page);
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!(path in payloads)) return route.fallback(); // the list fixtures answer first-party reads
    return route.fulfill({ json: payloads[path] });
  });
  await openAlmanac(page, `/motion/${indoorId}`);
  await expect(
    page.locator('[data-composition="almanac-activity-detail"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/motion/<id>");
});

test("almanac 390 dark: /night paints no Grapher border or muted text", async ({
  page,
}) => {
  await installNightFixtures(page);
  await openAlmanac(page, "/night");
  await expect(
    page.locator('[data-composition="almanac-sleep"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/night");
});

test("almanac 390 dark: /night/<id> paints no Grapher border or muted text", async ({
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
  await expectNoGrapherPaint(page, "/night/<id>");
});

test("almanac 390 dark: /library paints no Grapher border or muted text", async ({
  page,
}) => {
  await installLibraryFixtures(page);
  await openAlmanac(page, "/library");
  await expect(
    page.locator('[data-composition="almanac-media"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/library");
});

test("almanac 390 dark: /library/<id> paints no Grapher border or muted text", async ({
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
  await expectNoGrapherPaint(page, "/library/<id>");
});

test("almanac 390 dark: /reports paints no Grapher border or muted text", async ({
  page,
}) => {
  await installReportsFixtures(page);
  await openAlmanac(page, "/reports?date=2026-08");
  await expect(
    page.locator('[data-composition="almanac-reports"]'),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/reports");
});

test("almanac 390 dark: /expenses paints no Grapher border or muted text", async ({
  page,
}) => {
  await installExpensesFixtures(page);
  await openAlmanac(page, "/expenses");
  await expect(
    page.locator('[data-composition="almanac-expenses"]').first(),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/expenses");
});

test("almanac 390 dark: /to-go paints no Grapher border or muted text", async ({
  page,
}) => {
  await installTogoFixtures(page);
  await openAlmanac(page, "/to-go");
  await expect(page.getByLabel("New task")).toBeVisible();
  await expectNoGrapherPaint(page, "/to-go");
});

test("almanac 390 dark: /manual paints no Grapher border or muted text", async ({
  page,
}) => {
  await fakeSession(page, { setup_required: false, authenticated: true });
  await openAlmanac(page, "/manual");
  await expect(
    page.getByRole("heading", { name: "How to read your world." }),
  ).toBeVisible();
  await expectNoGrapherPaint(page, "/manual");
});

test("almanac 390 dark: /admin paints no Grapher border or muted text", async ({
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
  await expectNoGrapherPaint(page, "/admin");
});
