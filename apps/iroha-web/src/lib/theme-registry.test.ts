import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  THEME_IDS,
  THEME_ROUTES,
  type DesignLanguage,
} from "@iroha/shared/theme/themes";
import {
  GRAPHER_THEME,
  THEME_DEFINITIONS,
  getThemeComponent,
  getThemeDefinition,
  getThemeShell,
  hasThemeRoute,
} from "@iroha/shared/theme-ui/registry";

// The routes a SvelteKit route-group directory serves, as pathname strings:
// a +page.svelte at the group root serves /, one in a child directory serves
// the directory's path. Used to pin the first-paint script's route list.
function publicRoutes(dir: URL, prefix = ""): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === "+page.svelte") {
      routes.push(prefix === "" ? "/" : `/${prefix}`);
    } else if (entry.isDirectory()) {
      const childPrefix =
        prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      routes.push(...publicRoutes(new URL(`${entry.name}/`, dir), childPrefix));
    }
  }
  return routes;
}

describe("Iroha theme registry", () => {
  it("ships grapher and the almanac preview as the design languages", () => {
    expect(THEME_DEFINITIONS.map((theme) => theme.identity.id)).toEqual([
      "grapher",
      "almanac",
    ]);
  });

  it("keeps THEME_IDS and the registry in step", () => {
    expect([...THEME_IDS]).toEqual(
      THEME_DEFINITIONS.map((theme) => theme.identity.id),
    );
  });

  it("keeps the first-paint script's known language list in step with THEME_IDS", () => {
    // The inline script in app.html runs before any module can import the
    // registry, so it carries its own copy of the known ids. This test reads
    // the script's literal and fails when the two lists drift.
    const appHtml = readFileSync(
      new URL("../app.html", import.meta.url),
      "utf8",
    );
    const match = /var KNOWN_LANGUAGES = \[([^\]]*)\];/.exec(appHtml);
    expect(match, "app.html declares KNOWN_LANGUAGES").not.toBeNull();
    const listed = (match as RegExpMatchArray)[1]
      .split(",")
      .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    expect(listed).toEqual([...THEME_IDS]);
  });

  it("keeps the first-paint script's public route list in step with the (public) route group", () => {
    // The inline script picks the archive default from the path, so it
    // carries its own copy of the public routes. A route added to the
    // (public) group without updating that literal would silently open in
    // the cockpit's default; this test fails until the script names it.
    const appHtml = readFileSync(
      new URL("../app.html", import.meta.url),
      "utf8",
    );
    const match = /var PUBLIC_ROUTES = \[([^\]]*)\];/.exec(appHtml);
    expect(match, "app.html declares PUBLIC_ROUTES").not.toBeNull();
    const listed = (match as RegExpMatchArray)[1]
      .split(",")
      .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    // Every route the group serves: a +page.svelte at the group root serves
    // /, one nested below serves the directory path with the group prefix
    // and the +page.svelte filename removed.
    const served = publicRoutes(
      new URL("../routes/(public)/", import.meta.url),
    );
    served.sort();
    expect(listed.sort()).toEqual(served);
  });

  it("requires every theme to own its period control appearance", () => {
    expect(
      THEME_DEFINITIONS.map(
        (theme) => theme.primitives.periodControl.appearance,
      ),
    ).toEqual(THEME_DEFINITIONS.map((theme) => theme.identity.id));
  });

  it("keeps the curated page lenses and visual marks in the shared manifest", () => {
    for (const theme of THEME_DEFINITIONS) {
      expect(theme.identity.mark).toBeTruthy();
      expect(theme.identity.swatch).toMatch(/^#[0-9a-f]{6}$/i);
      for (const lens of Object.values(theme.identity.lenses)) {
        expect(lens.question).toBeTruthy();
        expect(lens.lead).toBeTruthy();
        expect(lens.time).toBeTruthy();
        expect(lens.interaction).toBeTruthy();
        expect(lens.detail).toBeTruthy();
        expect(lens.avoid).toBeTruthy();
      }
    }
    expect(
      new Set(
        THEME_DEFINITIONS.map((theme) => theme.identity.lenses.expenses.lead),
      ).size,
    ).toBe(THEME_DEFINITIONS.length);
    expect(
      new Set(
        THEME_DEFINITIONS.map((theme) => theme.identity.lenses.reports.lead),
      ).size,
    ).toBe(THEME_DEFINITIONS.length);
  });

  it("requires every curated theme to own every page renderer", () => {
    const curated = THEME_DEFINITIONS.filter(
      (theme) => theme.implementation === "curated",
    );
    expect(curated.map((theme) => theme.identity.id)).toEqual(["grapher"]);
    expect(curated.every((theme) => theme.components?.shell)).toBe(true);
    const routes = [
      "today",
      "daily",
      "activities",
      "sleep",
      "media",
      "dashboard",
      "activity-detail",
      "media-detail",
    ] as const;
    for (const theme of curated) {
      for (const route of routes) {
        expect(
          hasThemeRoute(theme, route),
          `${theme.identity.id}/${route}`,
        ).toBe(true);
      }
    }
    expect(getThemeDefinition("grapher").implementation).toBe("curated");
    expect(hasThemeRoute(getThemeDefinition("grapher"), "today")).toBe(true);
    expect(getThemeDefinition("grapher").components).toMatchObject({
      today: expect.anything(),
      daily: expect.anything(),
      activities: expect.anything(),
      sleep: expect.anything(),
      media: expect.anything(),
      dashboard: expect.anything(),
      "activity-detail": expect.anything(),
      "media-detail": expect.anything(),
    });
    expect(hasThemeRoute(getThemeDefinition("grapher"), "expenses")).toBe(true);
    expect(hasThemeRoute(getThemeDefinition("grapher"), "reports")).toBe(true);
  });

  it("requires every registered language to own a shell", () => {
    // The cockpit layout resolves the frame through the registry with a
    // Grapher fallback, so a language that loses its shell component would
    // silently render Grapher's; this pin makes that drift loud instead.
    for (const theme of THEME_DEFINITIONS) {
      expect(theme.components.shell, theme.identity.id).toBeTruthy();
      expect(getThemeShell(theme.identity.id)).toBe(theme.components.shell);
    }
    expect(getThemeShell("grapher")).toBe(GRAPHER_THEME.components.shell);
    expect(getThemeShell("almanac")).not.toBe(GRAPHER_THEME.components.shell);
  });

  it("registers almanac as a preview that owns its shell, Today, the record detail, the Media routes, Sleep, Reports and no other routes", () => {
    const almanac = getThemeDefinition("almanac");
    expect(almanac.implementation).toBe("preview");
    expect(almanac.routes).toEqual([
      "today",
      "activity-detail",
      "media",
      "media-detail",
      "sleep",
      "reports",
    ]);
    expect(Object.keys(almanac.components)).toEqual([
      "today",
      "shell",
      "activity-detail",
      "media",
      "media-detail",
      "sleep",
      "reports",
    ]);
  });

  it("resolves almanac's Today, record detail, Media and Sleep through the registry and falls back to grapher's renderer for the rest", () => {
    expect(getThemeComponent("almanac", "today")).toBe(
      getThemeDefinition("almanac").components.today,
    );
    expect(getThemeComponent("almanac", "today")).not.toBe(
      GRAPHER_THEME.components.today,
    );
    expect(getThemeComponent("almanac", "activity-detail")).toBe(
      getThemeDefinition("almanac").components["activity-detail"],
    );
    expect(getThemeComponent("almanac", "activity-detail")).not.toBe(
      GRAPHER_THEME.components["activity-detail"],
    );
    expect(getThemeComponent("almanac", "media")).toBe(
      getThemeDefinition("almanac").components.media,
    );
    expect(getThemeComponent("almanac", "media")).not.toBe(
      GRAPHER_THEME.components.media,
    );
    expect(getThemeComponent("almanac", "media-detail")).toBe(
      getThemeDefinition("almanac").components["media-detail"],
    );
    expect(getThemeComponent("almanac", "media-detail")).not.toBe(
      GRAPHER_THEME.components["media-detail"],
    );
    expect(getThemeComponent("almanac", "sleep")).toBe(
      getThemeDefinition("almanac").components.sleep,
    );
    expect(getThemeComponent("almanac", "sleep")).not.toBe(
      GRAPHER_THEME.components.sleep,
    );
    for (const route of THEME_ROUTES) {
      if (
        route === "today" ||
        route === "activity-detail" ||
        route === "media" ||
        route === "media-detail" ||
        route === "sleep" ||
        route === "reports"
      )
        continue;
      expect(getThemeComponent("almanac", route)).toBe(
        getThemeComponent("grapher", route),
      );
    }
    expect(getThemeComponent("grapher", "today")).toBe(
      GRAPHER_THEME.components.today,
    );
    expect(getThemeComponent("grapher", "sleep")).toBe(
      GRAPHER_THEME.components.sleep,
    );
  });

  it("throws for an unknown design language", () => {
    expect(() => getThemeDefinition("retired-thing" as DesignLanguage)).toThrow(
      /Unknown Iroha design language/,
    );
  });

  it("keeps report composition ownership distinct across languages", () => {
    const owners = THEME_DEFINITIONS.filter((theme) =>
      hasThemeRoute(theme, "reports"),
    );
    const reportComponents = owners.map((theme) => theme.components.reports);
    expect(reportComponents.every(Boolean)).toBe(true);
    expect(new Set(reportComponents).size).toBe(owners.length);
  });

  it("does not permit a partial production route tree on a curated theme", () => {
    for (const theme of THEME_DEFINITIONS) {
      if (theme.implementation !== "curated") continue;
      for (const route of THEME_ROUTES) {
        expect(theme.components[route]).toEqual(expect.anything());
      }
    }
  });

  it("keeps expense composition ownership distinct across languages", () => {
    const owners = THEME_DEFINITIONS.filter((theme) =>
      hasThemeRoute(theme, "expenses"),
    );
    const expenseComponents = owners.map((theme) => theme.components.expenses);
    expect(expenseComponents.every(Boolean)).toBe(true);
    expect(new Set(expenseComponents).size).toBe(owners.length);
  });
});
