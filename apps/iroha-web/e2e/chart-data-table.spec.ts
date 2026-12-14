import { test, expect, type Page } from "@playwright/test";
import { fakeSession } from "./session";

// The BarChart exact-values table once keyed its rows by the category label,
// and categories are caller data: MediaDetail labels progress events by day
// (event_at.slice(0, 10)), so two events on one date threw Svelte's
// each_key_duplicate at mount, where the pre-split unkeyed table rendered
// both. The table keys by position, so equal labels render as two rows.
const id = "00000000-0000-4000-8000-00000000d004";

async function fixtures(page: Page) {
  const unknown: string[] = [];
  const payloads: Record<string, unknown> = {
    [`/api/v1/media/${id}`]: {
      item: {
        id,
        title: "Synthetic twice-today book",
        media_type: "book",
        status: "in_progress",
        item_role: "standalone",
        position: 8,
        total: 20,
        unit: "chapters",
        last_update_at: "2026-09-14T18:00:00Z",
      },
      work: {
        id,
        work_kind: "book",
        primary_title: "Synthetic twice-today book",
        original_title: "",
        original_language: "",
        description: "",
      },
      creators: [],
      relations: [],
      events: [
        {
          id: "event-1",
          event_type: "progress",
          event_at: "2026-09-14T08:00:00Z",
          progress_percent: 30,
        },
        {
          id: "event-2",
          event_type: "progress",
          event_at: "2026-09-14T18:00:00Z",
          progress_percent: 45,
        },
      ],
      updates: [],
    },
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!(path in payloads)) {
      unknown.push(path);
      return route.fulfill({
        status: 404,
        json: { error: "Unknown fixture read" },
      });
    }
    return route.fulfill({ json: payloads[path] });
  });
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    display_name: "Synthetic owner",
  });
  return { unknown };
}

test("chart data table renders two rows whose category labels are equal", async ({
  page,
}) => {
  const fixture = await fixtures(page);
  await page.goto(`/library/${id}`);

  await expect(
    page.getByRole("heading", { name: "Synthetic twice-today book" }),
  ).toBeVisible();

  // Both same-day events reach the progress chart and its exact-values
  // table: two rows labelled 2026-09-14, each with its own percentage.
  const chart = page.getByRole("img", { name: /Complete chart/ });
  await expect(chart).toBeVisible();
  await page.getByText("View chart data").click();
  const table = page.getByRole("table");
  await expect(table).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(3); // header + both events
  await expect(table.getByRole("row", { name: /2026-09-14/ })).toHaveCount(2);
  await expect(table).toContainText("30%");
  await expect(table).toContainText("45%");

  expect(fixture.unknown).toEqual([]);
});
