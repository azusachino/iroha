import {
  THEME_IDENTITIES,
  THEME_ROUTES,
  isDesignLanguage,
  type DesignLanguage,
  type ThemeDefinition,
  type ThemeRoute,
} from "../theme/themes";
import GrapherActivities from "./grapher/Activities.svelte";
import GrapherActivityDetail from "./grapher/ActivityDetail.svelte";
import GrapherDaily from "./grapher/Daily.svelte";
import GrapherDashboard from "./grapher/Dashboard.svelte";
import GrapherExpenses from "./grapher/Expenses.svelte";
import GrapherMedia from "./grapher/Media.svelte";
import GrapherMediaDetail from "./grapher/MediaDetail.svelte";
import GrapherReports from "./grapher/Reports.svelte";
import GrapherShell from "./grapher/Shell.svelte";
import GrapherSleep from "./grapher/Sleep.svelte";
import GrapherToday from "./grapher/Today.svelte";

export const GRAPHER_COMPONENTS = {
  shell: GrapherShell,
  today: GrapherToday,
  daily: GrapherDaily,
  activities: GrapherActivities,
  "activity-detail": GrapherActivityDetail,
  sleep: GrapherSleep,
  media: GrapherMedia,
  "media-detail": GrapherMediaDetail,
  dashboard: GrapherDashboard,
  expenses: GrapherExpenses,
  reports: GrapherReports,
} as const;

export type ThemeComponents = typeof GRAPHER_COMPONENTS;

export const GRAPHER_THEME: ThemeDefinition<ThemeComponents> = {
  identity: THEME_IDENTITIES.grapher,
  implementation: "curated",
  primitives: { periodControl: { appearance: "grapher" } },
  routes: THEME_ROUTES,
  components: GRAPHER_COMPONENTS,
};

// Almanac is a preview: it owns no routes and no renderers yet, so every
// accessor falls back to Grapher's composition until its own land.
export const ALMANAC_THEME: ThemeDefinition<ThemeComponents> = {
  identity: THEME_IDENTITIES.almanac,
  implementation: "preview",
  primitives: { periodControl: { appearance: "almanac" } },
  routes: [],
  components: {},
};

export const THEME_DEFINITIONS: readonly ThemeDefinition<ThemeComponents>[] = [
  GRAPHER_THEME,
  ALMANAC_THEME,
];

export { isDesignLanguage };

export function getThemeDefinition(
  language: DesignLanguage,
): ThemeDefinition<ThemeComponents> {
  const definition = THEME_DEFINITIONS.find(
    (theme) => theme.identity.id === language,
  );
  if (!definition) {
    throw new Error(`Unknown Iroha design language: ${language}`);
  }
  return definition;
}

/** The one fallback: a language that does not own a page renderer renders
 * Grapher's, so no caller ever receives undefined for a known language. */
export function getThemeComponent(
  language: DesignLanguage,
  route: ThemeRoute,
): ThemeComponents[ThemeRoute] {
  const component = getThemeDefinition(language).components[route];
  return component ?? GRAPHER_COMPONENTS[route];
}

export function hasThemeRoute(
  theme: ThemeDefinition<ThemeComponents>,
  route: ThemeRoute,
): boolean {
  return theme.routes.includes(route);
}
