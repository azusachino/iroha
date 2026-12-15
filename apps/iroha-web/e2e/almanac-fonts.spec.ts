// Almanac's serif stack: the self-hosted Lora variable faces (upright and
// italic, the masthead is italic bold) load from the app's own origin, the
// `--almanac-font-serif` token leads with Lora and falls back to the system
// CJK serif stack, and no font request ever leaves for a third-party host.
// Almanac owns no renderers yet, so Today still paints inside Grapher's
// shell while the design-language tokens apply at the root; the faces are
// proven loaded through the FontFaceSet API, not a pixel snapshot (CJK
// glyph shapes vary by OS).
import { expect, test, type Page } from "@playwright/test";
import { fakeSession } from "./session";

const DAY = "2026-12-10";

/** A Today brief with one populated daily section, so the page really paints. */
async function fakeToday(page: Page) {
  const section = (key: string, data: unknown) => ({
    key,
    state: "ready",
    status: {
      availability: "supported",
      collection: "covered",
      operation: "idle",
      freshness: "within_cadence",
    },
    data,
  });
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/session") return route.fallback();
    if (url.pathname === "/api/v1/briefing") {
      return route.fulfill({
        json: {
          date: DAY,
          previous_date: "2026-12-09",
          next_date: "2026-12-11",
          sections: [
            section("daily", {
              items: [
                {
                  id: "almanac-fonts-daily",
                  day: DAY,
                  steps: 9000,
                  distance_km: 6.2,
                  resting_hr: 55,
                  ring: {
                    move_kcal: 420,
                    move_goal_kcal: 500,
                    exercise_min: 31,
                    exercise_goal_min: 30,
                    stand_hours: 10,
                    stand_goal_hours: 12,
                  },
                  source: "synthetic",
                },
              ],
              has_more: false,
            }),
            section("sleep", { items: [], has_more: false }),
            section("activities", { items: [], has_more: false }),
            section("media", {
              sessions: { items: [], has_more: false },
              dated_updates: { items: [], has_more: false },
            }),
          ],
        },
      });
    }
    if (url.pathname === "/api/v1/daily/dates") {
      return route.fulfill({ json: [DAY] });
    }
    if (url.pathname === "/api/v1/tasks") return route.fulfill({ json: [] });
    return route.fulfill({ status: 404, json: { error: "unknown fixture" } });
  });
  await fakeSession(page, { setup_required: false, authenticated: true });
}

test("almanac renders with self-hosted Lora and a CJK serif fallback", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("iroha-design-language", "almanac");
  });
  // Every off-origin font request: Google's font hosts, or any other host serving .woff2.
  const offOrigin: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    const fontRequest =
      /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) ||
      url.pathname.endsWith(".woff2");
    if (fontRequest && url.origin !== baseURL) offOrigin.push(request.url());
  });
  await fakeToday(page);

  await page.goto(`/today?date=${DAY}`);
  await expect(page.locator("html")).toHaveAttribute(
    "data-language",
    "almanac",
  );
  await expect(page.getByRole("img", { name: "Activity rings" })).toHaveCount(
    0,
  );
  // Almanac's Today composition consumes the token layer: the masthead is
  // the italic serif face, the ruled figures the upright one. The rings
  // became ruled figures (D3), so no ring gauge renders.
  await expect(
    page.getByRole("heading", { name: "The Iroha Daily" }),
  ).toBeVisible();

  const fonts = await page.evaluate(async () => {
    // The composition's faces load on demand; load them explicitly, then
    // wait for the queue.
    const [italicFaces, uprightFaces] = await Promise.all([
      document.fonts.load("italic 700 32px Lora"),
      document.fonts.load("400 16px Lora"),
    ]);
    await document.fonts.ready;
    return {
      checkItalic: document.fonts.check("italic 700 32px Lora"),
      checkUpright: document.fonts.check("400 16px Lora"),
      // A system-installed Lora would satisfy check() without the bundled
      // file, so the proof is the @font-face-backed FontFace itself: it only
      // exists when fonts.css declares it and its bytes really downloaded.
      italicFaces: italicFaces.map((face) => ({
        style: face.style,
        status: face.status,
      })),
      uprightFaces: uprightFaces.map((face) => face.status),
      stack: getComputedStyle(document.documentElement).getPropertyValue(
        "--almanac-font-serif",
      ),
    };
  });

  expect(fonts.checkItalic, "the italic masthead face is available").toBe(true);
  expect(fonts.checkUpright, "the upright body face is available").toBe(true);
  expect(
    fonts.italicFaces,
    "the italic face comes from the self-hosted @font-face, not a system font",
  ).toEqual([{ style: "italic", status: "loaded" }]);
  expect(
    fonts.uprightFaces,
    "the upright face comes from the self-hosted @font-face, not a system font",
  ).toEqual(["loaded"]);
  const stack = fonts.stack.trim();
  expect(stack.startsWith('"Lora"'), `stack starts with Lora: ${stack}`).toBe(
    true,
  );
  expect(
    stack.includes('"Noto Serif CJK SC"'),
    `stack falls back to the system CJK serif: ${stack}`,
  ).toBe(true);
  expect(offOrigin, "no font request leaves the app's origin").toEqual([]);
});
