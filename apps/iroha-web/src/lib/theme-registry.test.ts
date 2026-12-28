import { readFileSync } from "node:fs";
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
import { getDesignLanguage } from "./design-language";

describe("Iroha theme registry", () => {
  it("ships grapher and almanac as the design languages", () => {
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

  it("keeps the first-paint script's default in step with the app's", () => {
    const appHtml = readFileSync(
      new URL("../app.html", import.meta.url),
      "utf8",
    );
    const match = /var defaultLanguage = "([^"]*)";/.exec(appHtml);
    expect(match, "app.html declares defaultLanguage").not.toBeNull();
    // Without a document, getDesignLanguage() answers the app's default.
    expect((match as RegExpMatchArray)[1]).toBe(getDesignLanguage());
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
    expect(curated.map((theme) => theme.identity.id)).toEqual([
      "grapher",
      "almanac",
    ]);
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

  it("registers almanac as a curated language that owns its shell, Today, the record detail, the Media routes, Sleep, Reports, Activities, Dashboard, Daily, Expenses and no other routes", () => {
    const almanac = getThemeDefinition("almanac");
    expect(almanac.implementation).toBe("curated");
    expect(almanac.routes).toEqual([
      "today",
      "activity-detail",
      "media",
      "media-detail",
      "sleep",
      "reports",
      "activities",
      "dashboard",
      "daily",
      "expenses",
    ]);
    expect(Object.keys(almanac.components)).toEqual([
      "today",
      "shell",
      "activity-detail",
      "media",
      "media-detail",
      "sleep",
      "reports",
      "activities",
      "dashboard",
      "daily",
      "expenses",
    ]);
  });

  it("resolves almanac's owned pages through the registry and falls back to grapher's renderer for the rest", () => {
    for (const route of [
      "today",
      "activity-detail",
      "media",
      "media-detail",
      "sleep",
      "reports",
      "activities",
      "dashboard",
      "daily",
      "expenses",
    ] as const) {
      expect(getThemeComponent("almanac", route)).toBe(
        getThemeDefinition("almanac").components[route],
      );
      expect(getThemeComponent("almanac", route)).not.toBe(
        GRAPHER_THEME.components[route],
      );
    }
    for (const route of THEME_ROUTES) {
      if (
        route === "today" ||
        route === "activity-detail" ||
        route === "media" ||
        route === "media-detail" ||
        route === "sleep" ||
        route === "reports" ||
        route === "activities" ||
        route === "dashboard" ||
        route === "daily" ||
        route === "expenses"
      )
        continue;
      expect(getThemeComponent("almanac", route)).toBe(
        getThemeComponent("grapher", route),
      );
    }
    expect(getThemeComponent("almanac", "expenses")).toBe(
      getThemeDefinition("almanac").components.expenses,
    );
    expect(getThemeComponent("almanac", "expenses")).not.toBe(
      GRAPHER_THEME.components.expenses,
    );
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
