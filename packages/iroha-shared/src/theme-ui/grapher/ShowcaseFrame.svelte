<script lang="ts">
  import RouteHeader from "../../components/RouteHeader.svelte";
  import type { ShowcaseFrameProps } from "../components/showcase-frame-props";

  // Grapher's public showcase frame: the brand header (route header with the
  // site-name h1), the year select, the archive metadata line, and the section
  // tab bar — the part of the showcase that wraps every tab. Moved byte for
  // byte out of apps/iroha-web/src/lib/components/PublicShowcase.svelte so the
  // public registry can select it against Almanac's frame, leaving the public
  // component as the panels' host only. The brand link stays a snippet because
  // the app owns BrandMark; everything rendered here keeps its Grapher
  // markup and CSS unchanged.
  let {
    siteName,
    brand,
    context,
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

<RouteHeader title={siteName} {context}>
  {#snippet titleSnippet()}
    <div class="brand-lockup">
      {@render brand()}
      <h1 class="brand-title">{siteName}</h1>
    </div>
  {/snippet}
  {#if years.length > 0}
    <label class="scope-select">
      <span>Year</span>
      <select
        value={scope}
        aria-label="Archive year"
        onchange={(event) => onSelectYear(event.currentTarget.value)}
      >
        {#each years as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#snippet actions()}
    <div class="public-actions">
      <div class="hero-meta" aria-label="Archive metadata">
        <span>Live</span><span>
          Updated {generatedAt}
        </span><span>iroha v{version}</span>
      </div>
    </div>
  {/snippet}
</RouteHeader>

<div class="archive-tabs" role="tablist" aria-label="Archive sections">
  {#each tabs as { id: tab, label } (tab)}
    <button
      type="button"
      role="tab"
      id={`archive-tab-${tab}`}
      aria-selected={selectedTab === tab}
      aria-controls={`archive-panel-${tab}`}
      tabindex={selectedTab === tab ? 0 : -1}
      onclick={() => onSelectTab(tab)}
      onkeydown={onTabKeydown}
    >
      {label}
    </button>
  {/each}
</div>

<style>
  /* The classes below moved with the markup above; PublicShowcase keeps its
     own copies for the selected-activity hero, which is panel content and
     stays in the app beside BrandMark. The brand anchor itself arrives as a
     snippet, so it carries the caller's scope class: its rules (the anchor
     layout, its focus ring and the hover colour, which the caller keeps with
     a :global descendant for this h1) stay there. */
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .brand-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    color: var(--text);
    overflow-wrap: anywhere;
    transition: color 0.15s ease;
  }
  .scope-select {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--text-muted);
    font-size: var(--type-caption);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .scope-select select {
    font: inherit;
    letter-spacing: normal;
    text-transform: none;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm, 0.4rem);
    padding: 0.3rem 0.5rem;
  }
  .hero-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 1rem;
    color: var(--text-muted);
    font-size: var(--type-caption);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .hero-meta span + span {
    padding-left: 1rem;
    border-left: 1px solid var(--border);
  }
  .public-actions {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.35rem;
  }
  .public-actions .hero-meta {
    letter-spacing: normal;
    text-transform: none;
  }
  .public-actions .hero-meta span + span {
    padding-left: 0;
    border-left: 0;
  }
  @media (max-width: 640px) {
    .hero-meta span + span {
      padding-left: 0;
      border-left: 0;
    }
  }
  @media (max-width: 640px) {
    .public-actions {
      align-items: flex-start;
    }
  }
  .archive-tabs {
    display: flex;
    gap: 1.5rem;
    border-bottom: 1px solid var(--border);
    margin-bottom: 1.5rem;
  }
  .archive-tabs button {
    padding: 0.75rem 0.25rem;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font: inherit;
  }
  .archive-tabs button[aria-selected="true"] {
    border-bottom-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .archive-tabs button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
</style>
