<script lang="ts">
  import { page } from "$app/state";
  import { browser } from "$app/env";
  import {
    getActivity,
    getActivityRoute,
    getActivitySamplings,
    getActivityLaps,
    type Activity,
    type RoutePoint,
    type SamplingPoint,
    type Lap,
  } from "$lib/api";
  import RouteMap from "$lib/components/RouteMap.svelte";
  import ActivityDetailChart from "@iroha/shared/theme-ui/components/ActivityDetailChart.svelte";
  import ActivitySampleChart from "@iroha/shared/theme-ui/components/ActivitySampleChart.svelte";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import { isSwimming, sportLabel } from "$lib/sport";
  import { getThemeComponent } from "@iroha/shared/theme-ui/registry";
  import { useTheme } from "@iroha/shared/theme-ui/context.svelte";
  import { createAsyncResource } from "$lib/asyncResource.svelte";

  import {
    columnFor,
    derivedDistanceM as distanceFallbackM,
    detailChartFor,
    displayLapsFor,
    hasData,
    hasRouteLineFor,
    hrSamplingChartFor,
    processRoute,
    sampleRouteFromSamplings,
    xAxisFor,
    type DetailChart,
    type SamplingChart,
    type XAxis,
  } from "./motion-detail-series";
  import {
    elapsedXAxisFor,
    paceCaptionFor,
    runSampleChartsFor,
    smoothedPaceFor,
  } from "./indoor-series";

  function displayTitle(title?: string, sport?: string): string {
    if (!title) return sportLabel(sport);
    if (sportLabel(title) === sportLabel(sport)) return sportLabel(sport);
    return title;
  }

  // The registry resolves the detail composition for the current design
  // language: Almanac's when selected, Grapher's otherwise. The data and
  // the contract stay here; only the composition varies.
  const themeContext = useTheme();
  const language = $derived(themeContext ? themeContext.language() : "grapher");
  const DetailComposition = $derived(
    getThemeComponent(language, "activity-detail"),
  );

  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";
  import { untrack } from "svelte";
  const id = $derived(page.params.id ?? "");
  const detailResource = createAsyncResource<{ id: string; value: Activity }>();
  const routeResource = createAsyncResource<{
    id: string;
    value: RoutePoint[];
  }>();
  const samplesResource = createAsyncResource<{
    id: string;
    value: SamplingPoint[];
  }>();
  const lapsResource = createAsyncResource<{ id: string; value: Lap[] }>();
  const activity = $derived(
    detailResource.data?.id === id ? detailResource.data.value : null,
  );
  const route = $derived(
    routeResource.data?.id === id ? routeResource.data.value : [],
  );
  const samplings = $derived(
    samplesResource.data?.id === id ? samplesResource.data.value : [],
  );
  const laps = $derived(
    lapsResource.data?.id === id ? lapsResource.data.value : [],
  );
  let readPanel = $state<HTMLElement>();
  async function loadActivity(selected = id) {
    await detailResource.run(async () => ({
      id: selected,
      value: await getActivity(selected),
    }));
  }
  async function loadRoute(selected = id) {
    await routeResource.run(async () => ({
      id: selected,
      value: (await getActivityRoute(selected)) ?? [],
    }));
  }
  async function loadSamples(selected = id) {
    await samplesResource.run(async () => ({
      id: selected,
      // Distance and running-speed samples let a routeless (indoor) record
      // pace and split itself; heart rate feeds the effort chart and lap HR;
      // power, stride and energy chart as their own elapsed-time panels.
      value:
        (await getActivitySamplings(selected, [
          "heart_rate",
          "running_speed",
          "distance",
          "running_power",
          "stride_length",
          "active_energy",
        ])) ?? [],
    }));
  }
  async function loadLaps(selected = id) {
    await lapsResource.run(async () => ({
      id: selected,
      value: (await getActivityLaps(selected)) ?? [],
    }));
  }
  let selectedRouteIndex = $state<number | null>(null);

  $effect(() => {
    const activityId = id;
    if (!activityId) return;
    untrack(() => {
      selectedRouteIndex = null;
      void loadActivity(activityId);
      void loadRoute(activityId);
      void loadSamples(activityId);
      void loadLaps(activityId);
    });
  });

  // A routed record reads its geography; a routeless one (indoor) reads its
  // own distance/heart-rate samples through a sample-derived point series,
  // opened at distance 0 so the lap splits span the whole run.
  const processedRoute = $derived(
    route.length > 0
      ? processRoute(route, samplings)
      : sampleRouteFromSamplings(samplings, activity?.started_at),
  );
  const derivedDistanceM = $derived(distanceFallbackM(activity, route));
  const xAxis = $derived<XAxis>(xAxisFor(processedRoute));
  const paceSeries = $derived<(number | null)[]>(
    smoothedPaceFor(processedRoute, activity?.sport_type),
  );
  const hrSeries = $derived(columnFor(processedRoute, (p) => p.heart_rate));
  const elevationSeries = $derived(
    columnFor(processedRoute, (p) => p.elevation_m),
  );
  const hasRouteLine = $derived(hasRouteLineFor(processedRoute));
  const routeReady = $derived(routeResource.data?.id === id);
  // One indoor decision for the whole page: a route line needs two finite
  // GPS fixes, so a one-point record reads as indoor here and every panel
  // (badge, laps-first order, sample chart) follows this single verdict.
  const indoor = $derived(routeReady && !hasRouteLine);
  const hrSamplingChart = $derived<SamplingChart | null>(
    hasRouteLine
      ? hrSamplingChartFor(samplings, hasData(hrSeries))
      : hrSamplingChartFor(samplings, false),
  );
  // A routed record charts pace, heart rate and elevation on its route axes
  // (distance when every point carries it, else time). A routeless one
  // (indoor) charts over elapsed time: its pace derives from the run's own
  // distance deltas with a 30 s rolling mean, and heart rate rides the same
  // axis; with no distance or speed stream, the sampled heart rate stands
  // alone as before.
  const detailChart = $derived<DetailChart | null>(
    hasRouteLine
      ? detailChartFor({
          xAxis,
          pace: paceSeries,
          heartRate: hrSeries,
          elevation: elevationSeries,
          hrSamplingChart,
        })
      : detailChartFor({
          xAxis: elapsedXAxisFor(processedRoute),
          pace: smoothedPaceFor(processedRoute, activity?.sport_type),
          heartRate: hrSeries,
          elevation: elevationSeries,
          hrSamplingChart,
        }),
  );
  // The indoor pace is derived, not measured, and the chart says so — but
  // only when a pace line is actually plotted: a run whose samples carry no
  // distance or speed stream (every Health Auto Export workout) draws heart
  // rate alone and must not caption a pace it does not show. A routed
  // record's pace is smoothed the same way and says so.
  const paceCaption = $derived(
    !hasData(detailChart?.pace ?? [])
      ? ""
      : indoor
        ? paceCaptionFor(samplings)
        : "Pace from the GPS route: 30 s rolling mean, blank where stopped",
  );
  // The run's other per-sample series (power, stride, energy), each its own
  // elapsed-time panel when the samples carry it. Indoor records only in
  // this slice: a routed record renders exactly as before.
  const samplePanels = $derived(
    indoor ? runSampleChartsFor(samplings, activity?.started_at) : [],
  );
  const displayLaps = $derived(displayLapsFor(laps, activity, processedRoute));

  function goBack(e: MouseEvent) {
    if (browser && window.history.length > 1) {
      e.preventDefault();
      window.history.back();
    }
  }
</script>

<svelte:head>
  <title
    >{activity
      ? `iroha · Motion · ${displayTitle(activity.title, activity.sport_type)}`
      : "iroha · Motion detail"}</title
  >
</svelte:head>

<section aria-label="Activity reads" tabindex="-1" bind:this={readPanel}>
  <a href="/motion" onclick={goBack}>← Back to Motion</a>
  {#if detailResource.error}<RetryNotice
      message={`Could not load activity: ${detailResource.error}`}
      retryLabel="Retry activity"
      onRetry={() => loadActivity()}
      focusTarget={readPanel}
    />{/if}
  {#if routeResource.error}<RetryNotice
      message={`Activity route unavailable: ${routeResource.error}`}
      retryLabel="Retry activity route"
      onRetry={() => loadRoute()}
      focusTarget={readPanel}
    />{/if}
  {#if samplesResource.error}<RetryNotice
      message={`Activity samples unavailable: ${samplesResource.error}`}
      retryLabel="Retry activity samples"
      onRetry={() => loadSamples()}
      focusTarget={readPanel}
    />{/if}
  {#if lapsResource.error}<RetryNotice
      message={`Activity laps unavailable: ${lapsResource.error}`}
      retryLabel="Retry activity laps"
      onRetry={() => loadLaps()}
      focusTarget={readPanel}
    />{/if}
  {#if routeResource.loading || samplesResource.loading || lapsResource.loading}<p
      role="status"
    >
      Loading activity streams…
    </p>{/if}
</section>
{#if activity || detailResource.loading}
  <LoadingBoundary resource={detailResource} label="Loading activity…">
    {#snippet children()}
      {#if activity}
        <DetailComposition
          {activity}
          {derivedDistanceM}
          {route}
          {samplings}
          laps={displayLaps}
          {routeReady}
          {indoor}
          samplesReady={samplesResource.data?.id === id}
          lapsDerived={displayLaps.some((lap) =>
            lap.id.startsWith("derived-lap-"),
          )}
        >
          {#snippet children()}
            {#if hasRouteLine}
              <section
                class="canonical-route-panel"
                aria-labelledby="route-map-title"
              >
                <header class="canonical-route-heading">
                  <div>
                    <p class="muted">Canonical geography</p>
                    <h2 id="route-map-title">Recorded route</h2>
                  </div>
                  <span class="muted">{processedRoute.length} GPS fixes</span>
                </header>
                <RouteMap
                  points={processedRoute}
                  selectedIndex={selectedRouteIndex}
                />
                <p class="muted swim-note">
                  {isSwimming(activity?.sport_type)
                    ? "Open-water GPS route; no pool intervals are inferred from this record."
                    : "The basemap and line use the canonical latitude/longitude record."}
                </p>
              </section>
              {#if detailChart}
                <ActivityDetailChart
                  {...detailChart}
                  paceLabel={isSwimming(activity?.sport_type)
                    ? "Pace / 100m"
                    : "Pace / km"}
                  caption={paceCaption}
                  onHover={(index) => (selectedRouteIndex = index)}
                />
              {/if}
            {:else if indoor}
              {#if detailChart}
                <ActivityDetailChart
                  {...detailChart}
                  paceLabel="Pace / km"
                  caption={paceCaption}
                />
              {/if}
              {#each samplePanels as panel (panel.type)}
                <ActivitySampleChart
                  xValues={panel.chart.x}
                  xLabel="Time (min)"
                  values={panel.chart.values}
                  title={`${panel.title} across the record`}
                  axisLabel={panel.axisLabel}
                  unit={panel.unit}
                  caption={panel.caption}
                />
              {/each}
            {/if}
          {/snippet}
        </DetailComposition>
      {/if}
    {/snippet}
  </LoadingBoundary>
{:else if detailResource.error}
  <p class="error">Failed to load activity: {detailResource.error}</p>
{/if}

<style>
  .canonical-route-panel {
    display: grid;
    /* Zero-minimum track so the map canvas's inline width cannot stretch
       the panel past a phone viewport. */
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--surface) 92%, transparent);
  }
  .canonical-route-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
  }
  .canonical-route-heading h2 {
    margin: 0.2rem 0 0;
    font-size: 1.2rem;
  }
  .canonical-route-panel :global(.map) {
    border-color: color-mix(in srgb, var(--accent) 32%, var(--border));
  }
  .canonical-route-panel .swim-note {
    margin: 0;
    font-size: 0.76rem;
  }
  .error {
    color: var(--danger);
  }
</style>
