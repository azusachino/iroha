import type { DesignLanguage } from "../theme/themes";
import { isDesignLanguage } from "../theme/themes";
import GrapherPublicShell from "./grapher/PublicShell.svelte";
import AlmanacPublicShell from "./almanac/PublicShell.svelte";
import GrapherShowcaseFrame from "./grapher/ShowcaseFrame.svelte";
import AlmanacShowcaseFrame from "./almanac/ShowcaseFrame.svelte";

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

export type PublicShellComponent = (typeof PUBLIC_SHELLS)[DesignLanguage];
export type PublicShowcaseFrameComponent =
  (typeof PUBLIC_SHOWCASE_FRAMES)[DesignLanguage];

export function getPublicShell(language: DesignLanguage): PublicShellComponent {
  return PUBLIC_SHELLS[language];
}

export function getPublicShowcaseFrame(
  language: DesignLanguage,
): PublicShowcaseFrameComponent {
  return PUBLIC_SHOWCASE_FRAMES[language];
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
