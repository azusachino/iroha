<script lang="ts">
  import { createLibraryState } from "./library-state.svelte";
  import { getThemeComponent } from "@iroha/shared/theme-ui/registry";
  import { useTheme } from "@iroha/shared/theme-ui/context.svelte";

  const l = createLibraryState();

  // The registry resolves the Media composition for the current design
  // language: Almanac's when selected, Grapher's otherwise. The data and the
  // contract stay here; only the composition varies.
  const themeContext = useTheme();
  const language = $derived(themeContext ? themeContext.language() : "grapher");
  const MediaComposition = $derived(getThemeComponent(language, "media"));
</script>

<svelte:head>
  <title>iroha · Library</title>
</svelte:head>

<section class="media-shell">
  <MediaComposition
    theme={language}
    items={l.items}
    aggregates={l.aggregatesForView}
    aggregatesLoading={l.aggregatesResource.loading}
    aggregatesReady={l.aggregatesResource.ready}
    aggregatesError={l.aggregatesResource.error}
    aggregatesScope={l.aggregatesScope}
    recordsLoading={l.libraryResource.loading}
    recordsReady={l.libraryResource.ready}
    recordsError={l.libraryResource.error}
    recordsScope={l.recordsScope}
    onRetryAggregates={l.loadAggregates}
    onRetryRecords={l.loadRecords}
    onRefresh={l.hardRefresh}
    refreshing={l.libraryResource.loading || l.aggregatesResource.loading}
    family={l.family}
    status={l.status}
    completedYear={l.completedYear}
    yearOptions={l.yearOptions}
    typeFamilies={l.typeFamilies}
    completions={l.completions}
    scores={l.scores}
    currentCompletedCount={l.aggregatesForView?.totals
      .current_completed_count ?? null}
    activeCount={l.activeCount}
    activeScope={l.activeScope}
    onFamily={l.selectFamily}
    onStatus={l.selectStatus}
    onYear={l.selectYear}
    onLoadMore={l.loadMore}
    hasMore={l.hasMore}
    loadingMore={l.loadingMore}
    loadMoreError={l.loadMoreError}
  />
</section>

<style>
  .media-shell {
    display: grid;
    gap: 1.75rem;
  }
</style>
