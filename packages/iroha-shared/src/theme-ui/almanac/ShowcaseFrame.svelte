<script lang="ts">
  // The Almanac showcase frame: the quiet archive-metadata line, the year row
  // and the section tabs — the part of the showcase that wraps every tab,
  // under the shell's masthead and double rule. The panels below stay the
  // archive's own; only this frame speaks the broadsheet.
  import YearRow from "./YearRow.svelte";
  import SectionTabs from "./SectionTabs.svelte";
  import type { ShowcaseFrameProps } from "../components/showcase-frame-props";

  // The brand and siteName props are part of the frame's shared contract but
  // unused here: the shell's masthead already carries the site name. The
  // context prop is the scope line Grapher shows under its brand h1 —
  // 'Observed year: 2026 · All sports' on Run, each section's own context on
  // the media tabs — so the Almanac frame carries the same information, set
  // in the theme's serif near the status line.
  let {
    generatedAt,
    version,
    context,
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
  <p class="scope">{context}</p>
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
  /* The scope line reads like a broadsheet dateline: the theme's serif, one
     step up from the status caption, muted like the years it names. It
     changes with the year and the tab because the caller derives the text
     from the same state Grapher's RouteHeader context does. */
  .scope {
    margin: 0;
    font-family: var(--almanac-font-serif);
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--almanac-ink-muted);
    overflow-wrap: anywhere;
  }
</style>
