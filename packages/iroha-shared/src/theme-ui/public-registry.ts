import type { Component, Snippet } from "svelte";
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
import GrapherStatTile from "../components/StatTile.svelte";
import GrapherPanelFrame from "../components/PanelFrame.svelte";
import AlmanacStatFigure from "./almanac/StatFigure.svelte";
import AlmanacStatRow from "./almanac/StatRow.svelte";
import type { StatFigureData } from "./almanac/StatRow.svelte";
import AlmanacRuledSection from "./almanac/RuledSection.svelte";
import AlmanacHowItWorks from "./almanac/HowItWorks.svelte";
import { HOW_IT_WORKS_TAB } from "./almanac/how-it-works";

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

// The Run tab's wrappers: the figure behind each stat and the section
// wrapper behind each chart panel. The panel keeps its data wiring and the
// rest of its markup shared; only these two swap by language. Grapher keeps
// its tiled stat grid in the panel itself (`statRow` stays undefined there);
// Almanac renders the whole row through its ruled `StatRow`, so the run
// tab's figures read like the media tabs' stat row.
type PublicRunStatFigureProps = {
  label: string;
  value: string;
  sub?: string;
  context?: string;
};
type PublicRunStatRowProps = {
  figures: StatFigureData[];
  ariaLabel: string;
  columns?: number;
};
type PublicRunSectionProps = {
  label: string;
  children: Snippet;
};

const PUBLIC_RUN_COMPOSITIONS: Record<
  DesignLanguage,
  {
    statFigure: Component<PublicRunStatFigureProps>;
    statRow: Component<PublicRunStatRowProps> | undefined;
    section: Component<PublicRunSectionProps>;
  }
> = {
  grapher: {
    statFigure: GrapherStatTile,
    statRow: undefined,
    section: GrapherPanelFrame,
  },
  almanac: {
    statFigure: AlmanacStatFigure,
    statRow: AlmanacStatRow,
    section: AlmanacRuledSection,
  },
};

// The showcase tab a language adds beside the archive's data tabs: the tab
// descriptor the showcase state appends to its section list and the panel
// composition rendered when it is selected. Grapher adds none — its showcase
// is unchanged — so the web component routes this choice through here rather
// than branching on the language itself.
export interface PublicShowcaseExtras {
  /** The extra tab appended to the archive's section list. */
  tab: { id: string; label: string; context: string };
  /** The panel composition rendered when the tab is selected. */
  panel: Component;
}

const PUBLIC_SHOWCASE_EXTRAS: Record<
  DesignLanguage,
  PublicShowcaseExtras | undefined
> = {
  grapher: undefined,
  almanac: {
    tab: HOW_IT_WORKS_TAB,
    panel: AlmanacHowItWorks,
  },
};

export type PublicShellComponent = (typeof PUBLIC_SHELLS)[DesignLanguage];
export type PublicShowcaseFrameComponent =
  (typeof PUBLIC_SHOWCASE_FRAMES)[DesignLanguage];
/** One language's media tab: its charts composition and its title list. */
export type PublicMediaComposition =
  (typeof PUBLIC_MEDIA_COMPOSITIONS)[DesignLanguage];
/** One language's whole reading composition (trend chart and year list). */
export type PublicReadingComposition =
  (typeof PUBLIC_READING_COMPOSITIONS)[DesignLanguage];
/** One language's Run tab wrappers: its stat figure, its optional whole-row
 * stat row and its ruled panel section. */
export type PublicRunComposition = {
  statFigure: Component<PublicRunStatFigureProps>;
  statRow: Component<PublicRunStatRowProps> | undefined;
  section: Component<PublicRunSectionProps>;
};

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

// The run panel picks its wrappers through this map, so a language swaps the
// stat figure and the panel section without the panel learning about either.
export function getPublicRunComposition(
  language: DesignLanguage,
): PublicRunComposition {
  return PUBLIC_RUN_COMPOSITIONS[language];
}

// The extra showcase tab a language contributes, or undefined when the
// language's showcase keeps only the data tabs (Grapher).
export function getPublicShowcaseExtras(
  language: DesignLanguage,
): PublicShowcaseExtras | undefined {
  return PUBLIC_SHOWCASE_EXTRAS[language];
}

// The effective design language for the public path: the first-paint script
// in app.html sets html[data-language] before anything paints — a stored
// choice when there is one, otherwise the route's own default (Almanac on
// the public archive routes, ADR 0014) — and nothing on the public path
// changes it, so a component may read it once at mount. This is the same
// rule the (public) layout applies to its shell; the layout keeps its own
// copy because a host without a document and an unknown stored id fall back
// to Grapher in both.
export function effectivePublicLanguage(): DesignLanguage {
  if (typeof document === "undefined") return "grapher";
  const attr = document.documentElement.dataset.language;
  return isDesignLanguage(attr) ? attr : "grapher";
}
