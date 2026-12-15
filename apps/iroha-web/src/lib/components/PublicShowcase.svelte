<script lang="ts">
  import { page } from "$app/state";

  import { formatDateOnly, formatDistance, formatDuration } from "$lib/format";
  import { site } from "$lib/public/site";
  import type { Activity, ShowcaseInitialData } from "$lib/public/types";
  import { formatSport } from "$lib/format";
  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";
  import {
    effectivePublicLanguage,
    getPublicShowcaseExtras,
    getPublicShowcaseFrame,
  } from "@iroha/shared/theme-ui/public-registry";
  import BrandMark from "$lib/components/BrandMark.svelte";
  import PublicShowcaseBooksPanel from "$lib/components/PublicShowcaseBooksPanel.svelte";
  import PublicShowcaseMediaPanel from "$lib/components/PublicShowcaseMediaPanel.svelte";
  import PublicShowcaseRunPanel from "$lib/components/PublicShowcaseRunPanel.svelte";
  import { createShowcaseState } from "$lib/public/showcase-state.svelte";

  let { initialData }: { initialData?: ShowcaseInitialData } = $props();

  // The frame — brand header, archive metadata, year control and tab bar —
  // belongs to the design language, so the registry selects it once at mount
  // by the same rule the (public) layout applies to the shell. The panels
  // below stay here; they are the archive's own content — except the extra
  // tab a language contributes beside the data tabs (Almanac's "How it
  // works"), whose descriptor and panel both arrive from the registry, so
  // this component never branches on the language itself.
  const language = effectivePublicLanguage();
  const Frame = getPublicShowcaseFrame(language);
  const extras = getPublicShowcaseExtras(language);
  const state = createShowcaseState(() => initialData, extras?.tab);
  // The shell decides the page's nameplate: Almanac's masthead owns the one
  // h1, so the archive's own states keep their content headings at h2 and
  // never repeat the site name; Grapher has no shell h1, so its headings
  // stay h1 there.
  const almanacShell = language === "almanac";
  const archiveContext = $derived(
    state.archiveTab === "run"
      ? `Observed year: ${state.selectedYear || "No records"} · ${state.sportFilter ? formatSport(state.sportFilter) : "All sports"}`
      : (state.archiveSections.find(
          (section) => section.id === state.archiveTab,
        )?.context ?? ""),
  );
  const generatedAt = $derived(formatDateOnly(state.meta.generated_at));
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
    <svelte:element this={almanacShell ? "h2" : "h1"}>
      Public activity data unavailable
    </svelte:element>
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
          {#if !almanacShell}<span class="brand-title">{site.name}</span>{/if}
        </a>
      </div>
      <svelte:element this={almanacShell ? "h2" : "h1"}>
        The shape of the miles.
      </svelte:element>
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
    <Frame
      siteName={site.name}
      context={archiveContext}
      {generatedAt}
      version={site.version}
      years={state.scopeOptions}
      scope={state.scope}
      onSelectYear={state.selectScope}
      tabs={state.archiveSections}
      selectedTab={state.archiveTab}
      onSelectTab={(tab) => (state.archiveTab = tab)}
      onTabKeydown={state.navigateArchiveTabs}
    >
      {#snippet brand()}
        <a
          class="brand"
          href={page.url.pathname === "/showcase" ? "/showcase" : "/"}
          aria-label={`${site.name} home`}
        >
          <BrandMark size={22} />
        </a>
      {/snippet}
    </Frame>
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
    {#if state.archiveTab === "run"}
      <PublicShowcaseRunPanel {state} />
    {:else if state.archiveTab === "books"}
      <PublicShowcaseBooksPanel {state} />
    {:else if state.activeMedia}
      <PublicShowcaseMediaPanel {state} section={state.activeMedia} />
    {:else if extras && state.archiveTab === extras.tab.id}
      <extras.panel />
    {/if}
  {/if}
{/if}

<style>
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
  /* The archive's nameplate h1 lives inside the selected frame component,
     so the hover colour reaches it through a global descendant while the
     hero's own span keeps the scoped path. */
  .brand:hover :global(.brand-title) {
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
  .hero h1,
  .hero h2 {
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
  @media (max-width: 640px) {
    .hero-meta span + span {
      padding-left: 0;
      border-left: 0;
    }
  }
</style>
