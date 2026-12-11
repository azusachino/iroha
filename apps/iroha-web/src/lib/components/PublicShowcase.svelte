<script lang="ts">
  import { page } from "$app/state";

  import { formatDateOnly, formatDistance, formatDuration } from "$lib/format";
  import { site } from "$lib/public/site";
  import type { Activity } from "$lib/public/types";
  import { formatSport } from "$lib/format";
  import RouteHeader from "@iroha/shared/components/RouteHeader.svelte";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";
  import BrandMark from "$lib/components/BrandMark.svelte";
  import PublicShowcaseBooksPanel from "$lib/components/PublicShowcaseBooksPanel.svelte";
  import PublicShowcaseMediaPanel from "$lib/components/PublicShowcaseMediaPanel.svelte";
  import PublicShowcaseRunPanel from "$lib/components/PublicShowcaseRunPanel.svelte";
  import {
    createShowcaseState,
    type ShowcaseInitialData,
  } from "$lib/public/showcase-state.svelte";

  let { initialData }: { initialData?: ShowcaseInitialData } = $props();

  const state = createShowcaseState(() => initialData);
</script>

<svelte:head>
  <title>{site.name} · public archive</title>
</svelte:head>

{#if state.loading}
  <div class="content public-loading">
    <div class="public-loading-box">
      <BrandMark size={36} />
      <p role="status">Loading public activity data…</p>
    </div>
  </div>
{:else if state.loadError}
  <div class="content">
    <h1>Public activity data unavailable</h1>
    <RetryNotice
      message={state.loadError}
      retryLabel="Try again"
      onRetry={() => void state.loadData()}
    />
  </div>
{:else}
  {#if state.selectedActivity}
    <header class="hero tile">
      <div class="hero-topline">
        <a
          class="brand"
          href={page.url.pathname === "/showcase" ? "/showcase" : "/"}
          aria-label={`${site.name} home`}
        >
          <BrandMark size={22} />
          <span class="brand-title">{site.name}</span>
        </a>
      </div>
      <h1>The shape of the miles.</h1>
      <p class="hero-summary">
        A public field guide to the routes and rhythms made visible.
      </p>
      <div class="hero-meta" aria-label="Archive metadata">
        <span>Live</span>
        <span>Updated {formatDateOnly(state.meta.generated_at)}</span>
        <span>iroha v{site.version}</span>
      </div>
    </header>
  {:else}
    <RouteHeader
      title={site.name}
      context={state.archiveTab === "run"
        ? `Observed year: ${state.selectedYear || "No records"} · ${state.sportFilter ? formatSport(state.sportFilter) : "All sports"}`
        : (state.archiveSections.find(
            (section) => section.id === state.archiveTab,
          )?.context ?? "")}
    >
      {#snippet titleSnippet()}
        <div class="brand-lockup">
          <a
            class="brand"
            href={page.url.pathname === "/showcase" ? "/showcase" : "/"}
            aria-label={`${site.name} home`}
          >
            <BrandMark size={22} />
          </a>
          <h1 class="brand-title">{site.name}</h1>
        </div>
      {/snippet}
      {#if state.scopeOptions.length > 0}
        <label class="scope-select">
          <span>Year</span>
          <select
            value={state.scope}
            aria-label="Archive year"
            onchange={(event) => state.selectScope(event.currentTarget.value)}
          >
            {#each state.scopeOptions as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </select>
        </label>
      {/if}
      {#snippet actions()}
        <div class="public-actions">
          <div class="hero-meta" aria-label="Archive metadata">
            <span>Live</span><span>
              Updated {formatDateOnly(state.meta.generated_at)}
            </span><span>iroha v{site.version}</span>
          </div>
        </div>
      {/snippet}
    </RouteHeader>
  {/if}

  {#snippet selectedRecord(activity: Activity)}
    <a href={page.url.pathname}>← Back to archive</a>
    <h2>{state.displayActivityTitle(activity)}</h2>
    <p>
      Distance: {formatDistance(activity.distance_m)} · Duration:
      {formatDuration(activity.duration_s)}
    </p>
  {/snippet}

  {#if state.selectedActivity}
    {#await import("$lib/components/ActivityDetailView.svelte")}
      <section class="tile" aria-busy="true">
        {@render selectedRecord(state.selectedActivity)}
        <p role="status">Loading activity details…</p>
      </section>
    {:then { default: DetailView }}
      <DetailView
        activity={state.selectedActivity}
        detail={state.selectedActivityDetail}
        routes={state.routes}
        backHref={page.url.pathname}
      />
    {:catch}
      <section class="tile" aria-busy="false">
        {@render selectedRecord(state.selectedActivity)}
        <p role="alert">
          Activity detail view unavailable. Record summary remains.
        </p>
        <button type="button" onclick={() => window.location.reload()}>
          Reload page
        </button>
      </section>
    {/await}
  {:else}
    {#if state.selectedActivityId && !state.selectedActivity && state.confirmedMissingActivityId === state.selectedActivityId}
      <section
        class="tile notice-tile"
        role="status"
        aria-label="Activity not found"
      >
        <p>
          This activity is not in the public archive. Showing the full archive
          instead.
        </p>
        <a href={page.url.pathname}>View the full archive</a>
      </section>
    {/if}
    <div class="archive-tabs" role="tablist" aria-label="Archive sections">
      {#each state.archiveSections as { id: tab, label } (tab)}
        <button
          type="button"
          role="tab"
          id={`archive-tab-${tab}`}
          aria-selected={state.archiveTab === tab}
          aria-controls={`archive-panel-${tab}`}
          tabindex={state.archiveTab === tab ? 0 : -1}
          onclick={() => (state.archiveTab = tab)}
          onkeydown={(event) => state.navigateArchiveTabs(event)}
        >
          {label}
        </button>
      {/each}
    </div>
    {#if state.archiveTab === "run"}
      <PublicShowcaseRunPanel {state} />
    {:else if state.archiveTab === "books"}
      <PublicShowcaseBooksPanel {state} />
    {:else if state.activeMedia}
      <PublicShowcaseMediaPanel {state} section={state.activeMedia} />
    {/if}
  {/if}
{/if}

<style>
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
  .public-loading {
    display: grid;
    place-items: center;
    min-height: 55vh;
  }
  .public-loading-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.25rem;
    color: var(--text-muted);
    font-size: 0.95rem;
    font-weight: 500;
  }
  .public-loading-box p {
    margin: 0;
  }
  .notice-tile {
    margin-bottom: 1.25rem;
  }
  .notice-tile a {
    color: var(--accent);
  }
  .hero {
    position: relative;
    overflow: hidden;
    padding: 2.25rem 1.75rem;
    margin-bottom: 1.25rem;
    background:
      radial-gradient(
        ellipse 70% 60% at 85% 15%,
        color-mix(in srgb, var(--accent) 14%, transparent),
        transparent 70%
      ),
      radial-gradient(
        ellipse 50% 50% at 15% 85%,
        color-mix(in srgb, #38bdf8 10%, transparent),
        transparent 70%
      ),
      var(--tile-surface);
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
  }
  .brand :global(.brand-mark) {
    flex: none;
    border-radius: 6px;
  }
  .brand:hover .brand-title {
    color: var(--accent);
  }
  .brand:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .hero-topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.4rem;
  }
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .hero h1 {
    margin: 0;
    font-size: clamp(var(--type-title), 5vw, var(--type-display));
    letter-spacing: -0.03em;
    font-weight: 800;
    background: linear-gradient(135deg, var(--text) 40%, var(--accent) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .hero-summary {
    max-width: 34rem;
    margin: 0.7rem 0 1.15rem;
    color: var(--text-muted);
    font-size: var(--type-body);
    line-height: 1.5;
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
  .brand-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    color: var(--text);
    overflow-wrap: anywhere;
    transition: color 0.15s ease;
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
</style>
