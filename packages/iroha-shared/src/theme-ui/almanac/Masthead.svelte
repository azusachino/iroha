<script lang="ts">
  import type { Snippet } from "svelte";

  // The Almanac nameplate: a letterspaced small-caps kicker over a large
  // italic bold serif title, with an optional dateline under it. `title` is
  // h1-capable: `as` picks the element, so a page whose masthead is its own
  // heading renders the title as an `h1`, while a shell whose content still
  // owns the page's single h1 renders it as a `p` until that content is
  // ported. A snippet title covers a rich nameplate.
  let {
    kicker,
    title,
    dateline,
    as = "h1",
  }: {
    kicker: string;
    title: string | Snippet;
    dateline?: string;
    as?: "h1" | "p";
  } = $props();
</script>

{#snippet titleContent()}
  {#if typeof title === "string"}
    {title}
  {:else}
    {@render title()}
  {/if}
{/snippet}

<div class="masthead">
  <p class="kicker">{kicker}</p>
  {#if as === "h1"}
    <h1 class="title">{@render titleContent()}</h1>
  {:else}
    <p class="title">{@render titleContent()}</p>
  {/if}
  {#if dateline}
    <p class="dateline">{dateline}</p>
  {/if}
</div>

<style>
  .masthead {
    text-align: center;
    padding-block-end: var(--space-3);
  }

  .kicker {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  .title {
    margin-block-start: var(--space-1);
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-masthead);
    font-style: italic;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1.1;
    color: var(--almanac-ink);
  }

  .dateline {
    margin-block-start: var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
</style>
