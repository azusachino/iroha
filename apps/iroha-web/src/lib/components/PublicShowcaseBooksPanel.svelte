<script lang="ts">
  import {
    effectivePublicLanguage,
    getPublicReadingComposition,
  } from "@iroha/shared/theme-ui/public-registry";
  import type { ShowcaseState } from "$lib/public/showcase-state.svelte";

  let { state }: { state: ShowcaseState } = $props();

  // The language picks the reading composition once at mount — the trend
  // chart and the year list — by the same rule the shell, the frame and the
  // media panel use: nothing on the public path changes html[data-language],
  // so the tab never flashes a second language.
  const Reading = getPublicReadingComposition(effectivePublicLanguage());
</script>

<div
  class="dashboard"
  role="tabpanel"
  id="archive-panel-books"
  aria-labelledby="archive-tab-books"
  tabindex="0"
>
  <section class="section-heading" bind:this={state.tabs.booksSectionEl}>
    <h2>Reading</h2>
  </section>

  <!-- A year change refetches quietly: replacing the panel would throw
         away the reader's own window on the trend chart. -->
  {#if state.tabs.books.loading && state.tabs.books.items.length === 0}
    <p class="muted">Loading reading list…</p>
  {:else if state.tabs.books.unavailable}
    <p class="muted">Reading list is temporarily unavailable.</p>
  {:else if state.tabs.books.items.length === 0}
    <p class="muted">No reading records yet.</p>
  {:else}
    <Reading
      books={state.tabs.books.items}
      years={state.meta.years ?? []}
      selected={state.scope}
      onSelect={state.selectScope}
      undatedCount={state.undatedCount("books")}
      undatedStartsOpen={state.undatedStartsOpen("books")}
      undatedBooks={state.tabs.booksUndated.rows}
      undatedLoading={state.tabs.booksUndated.loading}
      undatedFailed={state.tabs.booksUndated.failed}
      onRequestUndated={() => state.tabs.booksUndated.ensure()}
    />
  {/if}
</div>

<style>
  .dashboard {
    display: grid;
    gap: 1rem;
  }
  .section-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    margin: 1.5rem 0 0.75rem;
  }
  .section-heading h2 {
    margin: 0;
    font-size: var(--type-title);
    letter-spacing: -0.02em;
  }
</style>
