// Fixtures for the Almanac Today slice: a signed-in owner whose briefing
// carries a fully recorded day — ring goals recorded that day, one main sleep
// night with stages, two activity sessions and four media sessions (two CJK
// titles) plus one dated provider update. The day is the real current day in
// the owner's zone, so the masthead's volume year and dateline are the live
// ones. Mirrors today-visual-regressions' fixture shape; unknown endpoints
// 404 loudly so the spec can assert none were needed.
import type { Page } from "@playwright/test";
import { fakeSession } from "./session";

const status = {
  availability: "supported",
  collection: "covered",
  operation: "idle",
  freshness: "within_cadence",
};

function tokyoToday(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(
    new Date(),
  );
}

function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export async function installAlmanacTodayFixtures(page: Page) {
  const day = tokyoToday();
  const previousDay = shiftDay(day, -1);
  // Two more fixture days behind ?date=: the same records with every ring
  // goal stripped (the rings draw tracks only and every legend line keeps
  // the honest "no goal recorded · no recent history" note), and a day with
  // sessions and sleep but no daily row at all (the figures column must say
  // what is missing instead of drawing blank).
  const noGoalsDay = shiftDay(day, -2);
  const bareDay = shiftDay(day, -3);
  const unknown: string[] = [];
  const section = (key: string, data: unknown) => ({
    key,
    state: "ready",
    status,
    data,
  });
  const recorded = {
    date: day,
    previous_date: previousDay,
    next_date: shiftDay(day, 1),
    sections: [
      section("daily", {
        items: [
          {
            id: "almanac-daily",
            day,
            steps: 13509,
            distance_km: 9.28,
            resting_hr: 54,
            ring: {
              move_kcal: 512,
              move_goal_kcal: 600,
              move_goal_source: "recorded",
              exercise_min: 38,
              exercise_goal_min: 45,
              exercise_goal_source: "recorded",
              stand_hours: 9,
              stand_goal_hours: 12,
              stand_goal_source: "recorded",
            },
            source: "synthetic",
          },
        ],
        has_more: false,
      }),
      section("sleep", {
        items: [
          {
            id: "almanac-sleep",
            wake_date: day,
            started_at: `${previousDay}T14:00:00Z`,
            ended_at: `${day}T22:20:00Z`,
            time_in_bed_s: 26520,
            asleep_s: 26295,
            efficiency: 0.97,
            is_main_sleep: true,
            awake_s: 780,
            rem_s: 6480,
            core_s: 13200,
            deep_s: 5400,
            unspecified_s: 0,
          },
        ],
        has_more: false,
      }),
      section("activities", {
        items: [
          {
            id: "almanac-walk",
            title: "Morning Walk",
            sport_type: "walk",
            started_at: `${previousDay}T22:12:00Z`,
            ended_at: `${previousDay}T22:44:00Z`,
            timezone: "Asia/Tokyo",
            duration_s: 1930,
            moving_time_s: 1930,
            distance_m: 3100,
            avg_pace_s_per_km: 622,
            avg_hr: 112,
          },
          {
            id: "almanac-elliptical",
            title: "Elliptical",
            sport_type: "elliptical",
            started_at: `${day}T11:43:00Z`,
            ended_at: `${day}T11:53:00Z`,
            timezone: "Asia/Tokyo",
            duration_s: 603,
            moving_time_s: 603,
            distance_m: 1530,
            avg_pace_s_per_km: 394,
            avg_hr: 142,
          },
        ],
        has_more: false,
      }),
      section("media", {
        sessions: {
          items: [
            {
              id: "almanac-media-1",
              media_id: "m-1",
              title: "Nia Liston: The Merciless Maiden",
              original_title: "ニア・リストンの無慈悲なメイデン",
              event_type: "progressed",
              unit: "episodes",
              position: 3,
              occurred_at: `${day}T11:58:00Z`,
            },
            {
              id: "almanac-media-2",
              media_id: "m-2",
              title:
                "相反的你和我，我们不可能成为恋人！绝对不行。（※似乎可行？）",
              event_type: "finished",
              occurred_at: `${day}T10:20:00Z`,
            },
            {
              id: "almanac-media-3",
              media_id: "m-3",
              title: "太白金星有点烦",
              event_type: "progressed",
              progress_percent: 62,
              occurred_at: `${day}T03:41:00Z`,
            },
            {
              id: "almanac-media-4",
              media_id: "m-4",
              title: "Encouragement of Climb Season 3 OVA",
              event_type: "finished",
              occurred_at: `${previousDay}T23:05:00Z`,
            },
          ],
          has_more: false,
        },
        dated_updates: {
          items: [
            {
              id: "almanac-update-1",
              media_id: "m-1",
              title: "Nia Liston: The Merciless Maiden",
              source_kind: "anilist",
              change_kind: "progress",
              time_basis: "provider_recorded",
              observed_at: `${day}T12:00:00Z`,
              effective_on: day,
              repeat_count: 1,
            },
          ],
          has_more: false,
        },
      }),
    ],
  };
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/session") return route.fallback();
    if (url.pathname === "/api/v1/briefing") {
      const requested = url.searchParams.get("date") ?? day;
      if (requested === bareDay) {
        return route.fulfill({
          json: {
            date: requested,
            previous_date: shiftDay(requested, -1),
            next_date: day,
            sections: recorded.sections.map((s) =>
              s.key === "daily"
                ? section("daily", { items: [], has_more: false })
                : s.key === "media"
                  ? section("media", {
                      sessions: { items: [], has_more: false },
                      dated_updates: { items: [], has_more: false },
                    })
                  : s,
            ),
          },
        });
      }
      if (requested === noGoalsDay) {
        return route.fulfill({
          json: {
            ...recorded,
            date: requested,
            previous_date: shiftDay(requested, -1),
            next_date: day,
            sections: recorded.sections.map((s) => {
              if (s.key !== "daily") return s;
              const list = s.data as {
                items: Array<{ ring: Record<string, unknown> }>;
              };
              return section("daily", {
                items: list.items.map((row) => ({
                  ...row,
                  ring: Object.fromEntries(
                    Object.entries(row.ring).filter(
                      ([key]) => !key.includes("goal"),
                    ),
                  ),
                })),
                has_more: false,
              });
            }),
          },
        });
      }
      return route.fulfill({ json: recorded });
    }
    if (url.pathname === "/api/v1/daily/dates") {
      return route.fulfill({ json: [day] });
    }
    if (url.pathname === "/api/v1/tasks") return route.fulfill({ json: [] });
    unknown.push(url.pathname);
    return route.fulfill({ status: 404, json: { error: "unknown fixture" } });
  });
  await fakeSession(page, { setup_required: false, authenticated: true });
  return { day, noGoalsDay, bareDay, unknown };
}
