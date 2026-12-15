<script lang="ts">
  import {
    effectivePublicLanguage,
    getPublicMediaComposition,
  } from "@iroha/shared/theme-ui/public-registry";
  import { toMediaRows } from "$lib/public/media";
  import type { ShowcaseState } from "$lib/public/showcase-state.svelte";
  import type { MediaSection } from "$lib/public/showcase-parts.svelte";

  let { state, section }: { state: ShowcaseState; section: MediaSection } =
    $props();

  // The language picks the media composition once at mount — the charts and
  // the title list — by the same rule the shell and the frame use: nothing on
  // the public path changes html[data-language], so the tab never flashes a
  // second language.
  const Media = getPublicMediaComposition(effectivePublicLanguage());
</script>

<div
  class="dashboard"
  role="tabpanel"
  id={`archive-panel-${section.id}`}
  aria-labelledby={`archive-tab-${section.id}`}
  tabindex="0"
>
  <section class="section-heading">
    <h2>{section.label}</h2>
    {#if "note" in section}<p class="muted">
        {section.note}
      </p>{/if}
  </section>

  {#if section.part.loading}
    <p class="muted">Loading {section.label.toLowerCase()} list…</p>
  {:else if section.part.unavailable}
    <p class="muted">{section.unavailable}</p>
  {:else}
    <!-- Charts above the list; an empty year shows notes, never blanks. -->
    <Media.charts
      family={section.id}
      familyLabel={section.label}
      entries={section.part.items}
      years={state.meta.years ?? []}
      scoreBuckets={state.meta.score_buckets}
      scoreUnrated={state.meta.score_unrated}
      selectedYear={state.scope}
    />
    {#if section.part.items.length === 0}
      <p class="muted">
        {state.undatedCount(section.id) > 0
          ? `No ${section.label.toLowerCase()} records in ${state.scope}.`
          : section.empty}
      </p>
    {:else}
      <Media.list
        label={`${section.label} list`}
        rows={toMediaRows(section.part.items)}
      />
    {/if}
  {/if}

  <!-- Undated records are not a year, so they are not an option in the
         Year control: each panel reaches its own from here. -->
  {#if state.undatedCount(section.id) > 0}
    <details
      class="undated-group"
      open={state.undatedStartsOpen(section.id)}
      ontoggle={(event) => state.openUndated(event, section.undated)}
    >
      <summary>
        Date unavailable ({state.undatedCount(section.id)})
      </summary>
      {#if section.undated.loading}
        <p class="muted">
          Loading {section.label.toLowerCase()} records with no date…
        </p>
      {:else if section.undated.failed}
        <p class="muted">{section.unavailable}</p>
      {:else if section.undated.rows.length === 0}
        <p class="muted">
          No {section.label.toLowerCase()} records with no date.
        </p>
      {:else}
        <Media.list
          label={`${section.label} list, date unavailable`}
          rows={toMediaRows(section.undated.rows)}
        />
      {/if}
    </details>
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
  .undated-group {
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
    margin-top: 0.75rem;
  }
  .undated-group > summary {
    width: fit-content;
    cursor: pointer;
    color: var(--text-muted);
    font-size: var(--type-label);
  }
  .undated-group > summary:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
</style>
