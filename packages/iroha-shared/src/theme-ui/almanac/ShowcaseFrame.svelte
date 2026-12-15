<script lang="ts">
  // The Almanac showcase frame: the quiet archive-metadata line, the year row
  // and the section tabs — the part of the showcase that wraps every tab,
  // under the shell's masthead and double rule. The panels below stay the
  // archive's own; only this frame speaks the broadsheet.
  import YearRow from "./YearRow.svelte";
  import SectionTabs from "./SectionTabs.svelte";
  import type { ShowcaseFrameProps } from "../components/showcase-frame-props";

  // The brand, siteName and context props are part of the frame's shared
  // contract but unused here: the shell's masthead already carries the site
  // name, and the prototype's frame reads no observed-year context line.
  let {
    generatedAt,
    version,
    years,
    scope,
    onSelectYear,
    tabs,
    selectedTab,
    onSelectTab,
    onTabKeydown,
  }: ShowcaseFrameProps = $props();
</script>

<div class="showcase-frame">
  <p class="status">Live · Updated {generatedAt} · iroha v{version}</p>
  {#if years.length > 0}
    <YearRow {years} selected={scope} {onSelectYear} />
  {/if}
  <SectionTabs {tabs} selected={selectedTab} {onSelectTab} {onTabKeydown} />
</div>

<style>
  .showcase-frame {
    display: grid;
    gap: var(--space-2);
    margin-block-end: var(--space-5);
  }
  .status {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
</style>
