import type { DesignLanguage } from "../theme/themes";
import { isDesignLanguage } from "../theme/themes";
import GrapherPublicShell from "./grapher/PublicShell.svelte";
import AlmanacPublicShell from "./almanac/PublicShell.svelte";
import GrapherShowcaseFrame from "./grapher/ShowcaseFrame.svelte";
import AlmanacShowcaseFrame from "./almanac/ShowcaseFrame.svelte";
import GrapherPublicMediaCharts from "./grapher/PublicMediaCharts.svelte";
import AlmanacPublicMediaCharts from "./almanac/PublicMediaCharts.svelte";
import GrapherPublicMediaList from "./components/PublicMediaList.svelte";
import AlmanacPublicMediaList from "./almanac/PublicMediaList.svelte";
import GrapherPublicReading from "./grapher/PublicReading.svelte";
import AlmanacPublicBooks from "./almanac/PublicBooks.svelte";

// The public archive's own registry: it maps a design language to its
// public shell and its showcase frame, and imports only those public
// components. The public path imports this file and nothing else from
// theme-ui — unlike registry.ts it must never pull a cockpit composition, or
// the public first load would fetch every cockpit route chunk
// (e2e/public-shell.spec.ts asserts that).
const PUBLIC_SHELLS = {
  grapher: GrapherPublicShell,
  almanac: AlmanacPublicShell,
} as const satisfies Record<DesignLanguage, unknown>;

const PUBLIC_SHOWCASE_FRAMES = {
  grapher: GrapherShowcaseFrame,
  almanac: AlmanacShowcaseFrame,
} as const satisfies Record<DesignLanguage, unknown>;

const PUBLIC_MEDIA_COMPOSITIONS = {
  grapher: {
    charts: GrapherPublicMediaCharts,
    list: GrapherPublicMediaList,
  },
  almanac: {
    charts: AlmanacPublicMediaCharts,
    list: AlmanacPublicMediaList,
  },
} as const satisfies Record<DesignLanguage, unknown>;

const PUBLIC_READING_COMPOSITIONS = {
  grapher: GrapherPublicReading,
  almanac: AlmanacPublicBooks,
} as const satisfies Record<DesignLanguage, unknown>;

export type PublicShellComponent = (typeof PUBLIC_SHELLS)[DesignLanguage];
export type PublicShowcaseFrameComponent =
  (typeof PUBLIC_SHOWCASE_FRAMES)[DesignLanguage];
/** One language's media tab: its charts composition and its title list. */
export type PublicMediaComposition =
  (typeof PUBLIC_MEDIA_COMPOSITIONS)[DesignLanguage];
/** One language's whole reading composition (trend chart and year list). */
export type PublicReadingComposition =
  (typeof PUBLIC_READING_COMPOSITIONS)[DesignLanguage];

export function getPublicShell(language: DesignLanguage): PublicShellComponent {
  return PUBLIC_SHELLS[language];
}

export function getPublicShowcaseFrame(
  language: DesignLanguage,
): PublicShowcaseFrameComponent {
  return PUBLIC_SHOWCASE_FRAMES[language];
}

// The media panel renders its charts and its title list through this map, so
// a language adds its own compositions without the app learning about either.
export function getPublicMediaComposition(
  language: DesignLanguage,
): PublicMediaComposition {
  return PUBLIC_MEDIA_COMPOSITIONS[language];
}

// The reading panel renders its whole composition through this map, so a
// language adds its own books tab without the app learning about either.
export function getPublicReadingComposition(
  language: DesignLanguage,
): PublicReadingComposition {
  return PUBLIC_READING_COMPOSITIONS[language];
}

// The effective design language for the public path: the first-paint script
// in app.html sets html[data-language] (and keeps a stored choice) before
// anything paints, and nothing on the public path changes it, so a component
// may read it once at mount. This is the same rule the (public) layout applies
// to its shell; the layout keeps its own copy because a host without a
// document and an unknown stored id fall back to Grapher in both.
export function effectivePublicLanguage(): DesignLanguage {
  if (typeof document === "undefined") return "grapher";
  const attr = document.documentElement.dataset.language;
  return isDesignLanguage(attr) ? attr : "grapher";
}
