// Today regressions the owner saw on the v0.7.0-rc1 deployment. Each test
// drives the real Today composition with the shape of the screenshot's day
// (goals unavailable, one indoor run, one media change) and measures the
// rendered result rather than the intended markup.
import { expect, test, type Page } from "@playwright/test";
import { fakeSession } from "./session";

const status = {
  availability: "supported",
  collection: "covered",
  operation: "idle",
  freshness: "within_cadence",
};

export async function todayFixtures(
  page: Page,
  options: { goals?: boolean } = {},
) {
  const goals = options.goals ?? false;
  const unknown: string[] = [];
  const day = "2026-12-10";
  const section = (key: string, data: unknown) => ({
    key,
    state: "ready",
    status,
    data,
  });
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/session") return route.fallback();
    if (url.pathname === "/api/v1/briefing") {
      return route.fulfill({
        json: {
          date: day,
          previous_date: "2026-12-09",
          next_date: "2026-12-11",
          sections: [
            section("daily", {
              items: [
                {
                  id: "today-daily",
                  day,
                  steps: 13509,
                  distance_km: 9.28,
                  resting_hr: 79,
                  ring: {
                    move_kcal: 750,
                    move_goal_kcal: goals ? 600 : 0,
                    exercise_min: 70,
                    exercise_goal_min: goals ? 30 : 0,
                    stand_hours: 12,
                    stand_goal_hours: goals ? 12 : 0,
                  },
                  source: "synthetic",
                },
              ],
              has_more: false,
            }),
            section("sleep", {
              items: [
                {
                  id: "today-sleep",
                  wake_date: day,
                  started_at: "2026-12-09T23:00:00Z",
                  ended_at: "2026-12-10T07:20:00Z",
                  time_in_bed_s: 26377,
                  asleep_s: 26295,
                  efficiency: 0.97,
                },
              ],
              has_more: false,
            }),
            section("activities", {
              items: [
                {
                  id: "today-ride",
                  title: "Indoor Run",
                  sport_type: "run",
                  started_at: "2026-12-10T09:00:00Z",
                  ended_at: "2026-12-10T09:15:52Z",
                  duration_s: 952,
                  moving_time_s: 952,
                  distance_m: 2010,
                  avg_pace_s_per_km: 474,
                  avg_hr: 149,
                },
              ],
              has_more: false,
            }),
            section("media", {
              sessions: {
                items: [
                  {
                    id: "today-media",
                    media_id: "m-1",
                    title: "Beast Tamer",
                    original_title:
                      "勇者パーティーを追放されたビーストテイマー",
                    event_type: "progress",
                    progress_percent: 42,
                    occurred_at: `${day}T12:00:00Z`,
                  },
                ],
                has_more: false,
              },
              dated_updates: { items: [], has_more: false },
            }),
          ],
        },
      });
    }
    if (url.pathname === "/api/v1/daily/dates") {
      return route.fulfill({ json: [day] });
    }
    if (url.pathname === "/api/v1/tasks") return route.fulfill({ json: [] });
    unknown.push(url.pathname);
    return route.fulfill({ status: 404, json: { error: "unknown fixture" } });
  });
  await fakeSession(page, { setup_required: false, authenticated: true });
  return { unknown };
}

test("the activity ring draws a coloured arc for each ring with a goal", async ({
  page,
}) => {
  const fixture = await todayFixtures(page, { goals: true });
  await page.goto("/today?date=2026-12-10");
  const gauge = page.getByRole("img", { name: "Activity rings" });
  await expect(gauge).toBeVisible();
  await expect(gauge.locator("circle.arc")).toHaveCount(3);
  const arcs = await gauge.locator("circle.arc").evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return {
        dash: parseFloat(style.strokeDasharray),
        stroke: style.stroke,
      };
    }),
  );
  for (const arc of arcs) expect(arc.dash).toBeGreaterThan(0);
  expect(fixture.unknown).toEqual([]);
});

test("the day navigation chevrons are centred in their round buttons", async ({
  page,
}) => {
  await todayFixtures(page);
  await page.goto("/today?date=2026-12-10");
  for (const name of ["Previous day", "Next day"]) {
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    // A text guillemet ("\u2039") rides the font's quote height, so its ink sits
    // off the middle of the circle; the navigation mark has to be a real icon.
    await expect(button.locator("svg"), `${name} renders an icon`).toHaveCount(
      1,
    );
    const buttonBox = (await button.boundingBox())!;
    const iconBox = (await button.locator("svg").boundingBox())!;
    const dx = Math.abs(
      buttonBox.x + buttonBox.width / 2 - (iconBox.x + iconBox.width / 2),
    );
    const dy = Math.abs(
      buttonBox.y + buttonBox.height / 2 - (iconBox.y + iconBox.height / 2),
    );
    expect(dx, `${name} icon is centred horizontally: ${dx}`).toBeLessThan(1);
    expect(dy, `${name} icon is centred vertically: ${dy}`).toBeLessThan(1);
  }
});

test("the sessions sport mark renders as a rule, not a lone crescent", async ({
  page,
}) => {
  await todayFixtures(page);
  await page.goto("/today?date=2026-12-10");
  const link = page.getByRole("button", { name: "Indoor Run", exact: true });
  await expect(link).toBeVisible();
  expect((await link.textContent())?.trim()).toBe("Indoor Run");
  const mark = await link.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      width: parseFloat(style.borderLeftWidth),
      radius: parseFloat(style.borderTopLeftRadius),
      color: style.borderLeftColor,
      accent: getComputedStyle(document.documentElement).accentColor,
      height: node.getBoundingClientRect().height,
    };
  });
  // The mark is a 4px left rule. A corner radius wider than half the rule
  // rounds its two ends past each other and the rule degenerates into the
  // crescent the owner read as a stray "(".
  expect(mark.width).toBeGreaterThanOrEqual(3);
  expect(
    mark.radius,
    `corner radius ${mark.radius}px vs ${mark.width}px rule`,
  ).toBeLessThanOrEqual(mark.width / 2);
  // It is the sport's own colour, not the inherited text colour.
  const sport = await link.evaluate((node) =>
    getComputedStyle(node).getPropertyValue("--sport").trim(),
  );
  const resolved = await link.evaluate((node, variable) => {
    const probe = document.createElement("span");
    probe.style.color = variable;
    node.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, sport);
  expect(mark.color).toBe(resolved);
});

test("record table headers start where their own cells start", async ({
  page,
}) => {
  await todayFixtures(page);
  await page.goto("/today?date=2026-12-10");
  for (const label of ["Sessions", "Media record"]) {
    const table = page.getByRole("table", { name: label });
    await expect(table).toBeVisible();
    const offsets = await table.evaluate((node) => {
      const head = node.querySelector("thead tr");
      const body = node.querySelector("tbody tr");
      if (!head || !body) return null;
      const textLeft = (cell: Element) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const rect = range.getClientRects()[0];
        return rect ? rect.left : null;
      };
      return [...head.children].map((cell, index) => {
        const headLeft = textLeft(cell);
        const bodyLeft = textLeft(body.children[index]);
        if (headLeft == null || bodyLeft == null) return NaN;
        return Math.round(headLeft - bodyLeft);
      });
    });
    expect(offsets, `${label} has a header and a body row`).not.toBeNull();
    expect(offsets, `${label} header text over its column`).toEqual(
      offsets!.map(() => 0),
    );
  }
});

test("the day picker's month chevrons are centred in their round buttons", async ({
  page,
}) => {
  await todayFixtures(page);
  await page.goto("/today?date=2026-12-10");
  await page.locator("main button[aria-haspopup='dialog']").click();
  const dialog = page.getByRole("dialog", { name: "Pick a day", exact: true });
  await expect(dialog).toBeVisible();
  // bits-ui's prev/next buttons carry their own aria-label, so address them by
  // the hooks it exposes rather than by an accessible name of our choosing.
  for (const [name, selector] of [
    ["Previous month", "[data-calendar-prev-button]"],
    ["Next month", "[data-calendar-next-button]"],
  ] as const) {
    const button = dialog.locator(selector);
    await expect(button).toBeVisible();
    await expect(button.locator("svg"), `${name} renders an icon`).toHaveCount(
      1,
    );
    const buttonBox = (await button.boundingBox())!;
    const iconBox = (await button.locator("svg").boundingBox())!;
    const dx = Math.abs(
      buttonBox.x + buttonBox.width / 2 - (iconBox.x + iconBox.width / 2),
    );
    const dy = Math.abs(
      buttonBox.y + buttonBox.height / 2 - (iconBox.y + iconBox.height / 2),
    );
    expect(dx, `${name} icon is centred horizontally: ${dx}`).toBeLessThan(1);
    expect(dy, `${name} icon is centred vertically: ${dy}`).toBeLessThan(1);
  }
});
