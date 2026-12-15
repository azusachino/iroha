<script lang="ts">
  import { goto } from "$app/navigation";
  import PeriodSelector from "@iroha/shared/components/PeriodSelector.svelte";
  import PeriodToolbar from "@iroha/shared/components/PeriodToolbar.svelte";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import { getThemeComponent } from "@iroha/shared/theme-ui/registry";
  import { useTheme } from "@iroha/shared/theme-ui/context.svelte";

  import { createMotionState } from "./motion-state.svelte";

  const m = createMotionState();

  // The registry resolves the Activities composition for the current design
  // language: Almanac's when selected, Grapher's otherwise. The data and the
  // contract stay here; only the composition varies.
  const themeContext = useTheme();
  const language = $derived(themeContext ? themeContext.language() : "grapher");
  const ActivitiesComposition = $derived(
    getThemeComponent(language, "activities"),
  );
</script>

<svelte:head>
  <title>iroha · Motion</title>
</svelte:head>

<section class="activities-shell">
  <LoadingBoundary
    resource={m.activitiesResource}
    preserveLayout
    label="Loading activities…"
  >
    <ActivitiesComposition
      theme={language}
      activities={m.activities}
      displaySummary={m.displaySummary}
      summaryLoading={m.summaryResource.loading}
      summaryError={m.summaryResource.error}
      summaryDistanceUnknownCount={m.summaryTotals?.distance_unknown_count ?? 0}
      boundsError={m.boundsResource.error}
      boundsLoading={m.boundsResource.loading}
      onRetryBounds={() => m.loadBounds()}
      summaryScope={m.summaryResource.data
        ? m.scopeLabel(m.summaryResource.data.scope)
        : ""}
      recordsScope={m.activitiesResource.data
        ? m.scopeLabel(m.activitiesResource.data.scope)
        : ""}
      recordsReady={m.activitiesResource.ready}
      onRetrySummary={() => m.loadSummary()}
      onRetryRecords={() => m.load(false)}
      onRetrySeries={() => {
        if (
          !m.selectedYear &&
          !m.matchesScope(m.summaryResource.data, m.buildParams())
        )
          return m.loadSummary();
        return m.loadActivitySeries();
      }}
      sportType={m.sportType}
      sportOptions={m.sportOptions}
      loading={m.activitiesResource.loading}
      error={m.activitiesResource.error}
      hasMore={m.canLoadMore}
      loadingMore={m.loadingMore}
      loadMoreError={m.loadMoreError}
      activitySeries={m.activitySeries}
      activityDurationSeries={m.activityDurationSeries}
      activitySeriesLoading={m.seriesResource.loading ||
        (!m.selectedYear && m.summaryResource.loading)}
      activitySeriesError={m.seriesResource.error ??
        (!m.selectedYear && m.summaryResource.error
          ? "Could not determine the movement series scope."
          : null)}
      activitySeriesScope={m.seriesResource.data
        ? m.scopeLabel(m.seriesResource.data.scope)
        : ""}
      onSportType={(value: string) => {
        m.sportType = value;
        m.syncUrl();
        void m.loadSummary();
      }}
      onLoadMore={() => m.load(true)}
      onOpenDetail={(id: string) => void goto(`/motion/${id}`)}
    >
      {#snippet children()}
        <PeriodToolbar
          title="Motion archive scope"
          ariaLabel="Motion period"
          onRefresh={() => void m.hardRefresh()}
          refreshing={m.activitiesResource.loading || m.summaryResource.loading}
        >
          <PeriodSelector
            year={m.selectedYear}
            month={m.selectedMonth}
            years={m.years}
            months={m.months}
            bounds={m.bounds}
            monthDisabled={!m.selectedYear}
            surface="inline"
            onYear={(value) => {
              m.selectedYear = value;
              m.handleYearChange();
            }}
            onMonth={(value) => {
              m.selectedMonth = value;
              m.handleMonthChange();
            }}
          />
        </PeriodToolbar>
      {/snippet}
    </ActivitiesComposition>
  </LoadingBoundary>
  {#if m.canLoadMore}
    <div
      bind:this={m.sentinel}
      class="motion-load-sentinel"
      data-testid="motion-load-sentinel"
      aria-hidden="true"
    ></div>
  {/if}
</section>

<style>
  .activities-shell {
    display: grid;
    gap: 1.25rem;
  }
</style>
