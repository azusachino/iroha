<script lang="ts">
  // An Almanac ruled section: a soft hairline over a small-caps label, the
  // prototype's section heading, with the panel's content under it. It is
  // the section wrapper that replaces Grapher's bordered `PanelFrame` when
  // the public archive renders in this language, built on slice 47's
  // `Rule.svelte` so the rule tokens stay in one place.
  import type { Snippet } from "svelte";
  import Rule from "./Rule.svelte";

  let {
    label,
    headingLevel = 2,
    children,
  }: {
    /** The small-caps section label over the rule. */
    label: string;
    headingLevel?: 2 | 3;
    children: Snippet;
  } = $props();

  const headingId = $props.id();
</script>

<section class="ruled-section" aria-labelledby={headingId}>
  <Rule variant="single" />
  {#if headingLevel === 3}
    <h3 id={headingId} class="ruled-label">{label}</h3>
  {:else}
    <h2 id={headingId} class="ruled-label">{label}</h2>
  {/if}
  {@render children()}
</section>

<style>
  .ruled-section {
    min-inline-size: 0;
  }
  .ruled-label {
    margin: var(--space-3) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
</style>
