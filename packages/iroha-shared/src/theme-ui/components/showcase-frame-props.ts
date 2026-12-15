import type { Snippet } from "svelte";

// The public showcase frame's one contract, shared by every language's frame
// so the archive passes one prop set regardless of which frame the public
// registry selected. A language's frame renders the parts it needs and leaves
// the rest out: Almanac's shell masthead already carries the brand and reads
// no observed-year context line, so its frame renders neither the brand
// snippet nor `siteName`/`brandHref`/`context`.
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
