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
import AlmanacReports from "./almanac/Reports.svelte";
import AlmanacActivities from "./almanac/Activities.svelte";
import AlmanacDashboard from "./almanac/Dashboard.svelte";
import AlmanacShell from "./almanac/Shell.svelte";
import AlmanacSleep from "./almanac/Sleep.svelte";
import AlmanacToday from "./almanac/Today.svelte";
import AlmanacActivityDetail from "./almanac/ActivityDetail.svelte";
import AlmanacMedia from "./almanac/Media.svelte";
import AlmanacMediaDetail from "./almanac/MediaDetail.svelte";
import AlmanacDaily from "./almanac/Daily.svelte";
import AlmanacExpenses from "./almanac/Expenses.svelte";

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

// Almanac is the default (ADR 0014): it owns the cockpit shell (the frame every page
// sits in, slice 57) and a composition for every cockpit page route —
// Today (slice 50), the Motion page (59), the Motion record detail (60),
// the Media library and record detail (62), Sleep's Night overview (61),
// Reports' monthly ledger (64), the Overview dashboard (63), the
// Daily/Patterns composition (58) and Expenses' ledger (65). Accessors
// for routes a language does not own fall back to Grapher's composition.
// The Night detail route renders shared charts directly and owns no
// composition.
export const ALMANAC_THEME: ThemeDefinition<ThemeComponents> = {
  identity: THEME_IDENTITIES.almanac,
  implementation: "curated",
  primitives: { periodControl: { appearance: "almanac" } },
  routes: [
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
  ],
  components: {
    today: AlmanacToday,
    shell: AlmanacShell,
    "activity-detail": AlmanacActivityDetail,
    media: AlmanacMedia,
    "media-detail": AlmanacMediaDetail,
    sleep: AlmanacSleep,
    reports: AlmanacReports,
    activities: AlmanacActivities,
    dashboard: AlmanacDashboard,
    daily: AlmanacDaily,
    expenses: AlmanacExpenses,
  },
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
 * Grapher's, so no caller ever receives undefined for a known language. The
 * route parameter narrows the component, so a caller asking for `today` gets
 * Today's props, not the whole route union. */
export function getThemeComponent<Route extends ThemeRoute>(
  language: DesignLanguage,
  route: Route,
): ThemeComponents[Route] {
  const component = getThemeDefinition(language).components[route];
  return component ?? GRAPHER_COMPONENTS[route];
}

export function hasThemeRoute(
  theme: ThemeDefinition<ThemeComponents>,
  route: ThemeRoute,
): boolean {
  return theme.routes.includes(route);
}

/** The cockpit shell for the effective language, with the same one fallback
 * as `getThemeComponent`: a language that owns no shell renders Grapher's,
 * so the frame around the cockpit never comes back undefined. */
export function getThemeShell(
  language: DesignLanguage,
): ThemeComponents["shell"] {
  const component = getThemeDefinition(language).components.shell;
  return component ?? GRAPHER_COMPONENTS.shell;
}
