import type { Snippet } from "svelte";

// The public showcase frame's one contract, shared by every language's frame
// so the archive passes one prop set regardless of which frame the public
// registry selected. A language's frame renders the parts it needs and leaves
// the rest out: Almanac's shell masthead already carries the site name, so its
// frame renders neither the brand snippet nor `siteName`/`brandHref` — but it
// does render `context` as the scope line (`Observed year: 2026 · All sports`
// on Run, each media section's own context elsewhere), set in the theme's
// serif near the status line since 01b37434.
export interface ShowcaseFrameProps {
  siteName: string;
  brand: Snippet;
  context: string;
  generatedAt: string;
  version: string;
  years: { value: string; label: string }[];
  scope: string;
  onSelectYear: (value: string) => void;
  tabs: { id: string; label: string }[];
  selectedTab: string;
  onSelectTab: (id: string) => void;
  onTabKeydown: (event: KeyboardEvent) => void;
}
