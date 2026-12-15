import type { DesignLanguage } from "../theme/themes";
import GrapherPublicShell from "./grapher/PublicShell.svelte";
import AlmanacPublicShell from "./almanac/PublicShell.svelte";

// The public archive's own registry: it maps a design language to its
// public shell and imports only the two public shells. The public path
// imports this file and nothing else from theme-ui — unlike registry.ts it
// must never pull a cockpit composition, or the public first load would
// fetch every cockpit route chunk (e2e/public-shell.spec.ts asserts that).
const PUBLIC_SHELLS = {
  grapher: GrapherPublicShell,
  almanac: AlmanacPublicShell,
} as const satisfies Record<DesignLanguage, unknown>;

export type PublicShellComponent = (typeof PUBLIC_SHELLS)[DesignLanguage];

export function getPublicShell(
  language: DesignLanguage,
): PublicShellComponent {
  return PUBLIC_SHELLS[language];
}
