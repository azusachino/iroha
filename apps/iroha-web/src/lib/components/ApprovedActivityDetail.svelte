<script lang="ts">
  import { BarChart } from "echarts/charts";
  import {
    GridComponent,
    LegendComponent,
    TooltipComponent,
  } from "echarts/components";
  import { use } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import {
    formatDate,
    formatDistance,
    formatDuration,
    formatElevation,
    formatHr,
  } from "$lib/format";
  import RoutesMap from "$lib/components/RoutesMap.svelte";
  import { DISPLAY_LOCALE } from "@iroha/shared/format/locale";
  import FusedActivityChart from "@iroha/shared/theme-ui/components/FusedActivityChart.svelte";
  import type { ActivityDetail } from "$lib/public/types";

  import ActivityCharts from "./ActivityCharts.svelte";
  import {
    displayLaps,
    formatActivityPace as formatPaceForSport,
    formatSummaryPace,
    heartRateSeries,
    heartRateZones,
    measuredHeartRate,
    paceSeries,
    processRoute,
    routeFeaturesFor,
  } from "./activity-detail-series";

  use([
    BarChart,
    CanvasRenderer,
    GridComponent,
    LegendComponent,
    TooltipComponent,
  ]);

  let { detail, backHref }: { detail: ActivityDetail; backHref: string } =
    $props();
  const route = $derived(detail.route);
  const sport = $derived(detail.activity.sport_type.toLowerCase());
  const isSwimming = $derived(sport.includes("swim"));
  const supportsDistanceSplits = $derived(
    /run|walk|hike|ride|cycl|swim/.test(sport),
  );
  const paceUnitMeters = $derived(isSwimming ? 100 : 1000);
  const paceLabel = $derived(isSwimming ? "Pace /100m" : "Pace /km");
  const heartRateSamples = $derived(
    detail.samplings.filter((sample) =>
      /heart|(^|_)hr($|_)/i.test(sample.sampling_type),
    ),
  );
  const sourceLaps = $derived(
    detail.laps.filter(
      (lap) =>
        lap.distance_m != null &&
        lap.distance_m > 0 &&
        lap.duration_s != null &&
        lap.duration_s > 0,
    ),
  );

  const processedRoute = $derived(processRoute(route, heartRateSamples));
  const xValues = $derived(
    processedRoute.map((point) => point.distance_m / 1000),
  );
  const paceValues = $derived(paceSeries(processedRoute, paceUnitMeters));
  const heartRateValues = $derived(
    heartRateSeries(processedRoute, heartRateSamples),
  );
  const elevationValues = $derived(
    processedRoute.map((point) => point.elevation_m ?? null),
  );
  const measured = $derived(measuredHeartRate(heartRateValues));
  const zones = $derived(heartRateZones(measured));
  const laps = $derived(
    displayLaps({
      sourceLaps,
      supportsDistanceSplits,
      processedRoute,
      paceUnitMeters,
    }),
  );
  const lapsAreDerived = $derived(sourceLaps.length === 0);

  const formatActivityPace = (value?: number): string =>
    formatPaceForSport(value, isSwimming);
  const summaryPace = $derived(formatSummaryPace(detail.activity, isSwimming));

  const routeFeatures = $derived(routeFeaturesFor(detail.activity, route));
</script>

<article class="grapher-detail tile">
  <a class="back-link" href={backHref}>← Back to archive</a>
  <header class="detail-hero">
    <div>
      <p class="kicker">Grapher / {detail.activity.sport_type} report</p>
      <h1>{detail.activity.title || detail.activity.sport_type}</h1>
      <p class="muted">
        {formatDate(detail.activity.started_at, detail.activity.timezone)}
      </p>
    </div>
    <div class="trace-count">
      <strong>{route.length.toLocaleString(DISPLAY_LOCALE)}</strong>
      <span>trace points</span>
    </div>
  </header>

  <div class="metric-grid">
    <div>
      <span>Distance</span><strong>
        {formatDistance(detail.activity.distance_m)}
      </strong>
    </div>
    <div>
      <span>Duration</span><strong>
        {formatDuration(detail.activity.duration_s)}
      </strong>
    </div>
    <div>
      <span>Moving time</span><strong>
        {formatDuration(detail.activity.moving_time_s)}
      </strong>
    </div>
    <div>
      <span>{paceLabel}</span><strong>{summaryPace}</strong>
    </div>
    <div>
      <span>Elevation</span><strong>
        {formatElevation(detail.activity.elevation_gain_m)}
      </strong>
    </div>
    <div>
      <span>Avg heart rate</span><strong>
        {formatHr(detail.activity.avg_hr)}
      </strong>
    </div>
  </div>

  {#if route.length > 1}
    <section class="panel map-panel">
      <div class="panel-heading">
        <div>
          <p class="kicker">Geography</p>
          <h2>Route trace</h2>
        </div>
        <span>Full activity detail</span>
      </div>
      <div class="map">
        <RoutesMap data={routeFeatures} showTable={false} />
      </div>
    </section>
  {/if}

  {#if route.length > 1}
    <section class="panel chart-panel">
      <div class="panel-heading">
        <div>
          <p class="kicker">Evidence stream</p>
          <h2>Pace, heart rate, elevation</h2>
        </div>
        <span>
          Distance · {processedRoute.length.toLocaleString(DISPLAY_LOCALE)} points
        </span>
      </div>
      <FusedActivityChart
        {xValues}
        xLabel="Distance (km)"
        pace={paceValues}
        heartRate={heartRateValues}
        elevation={elevationValues}
        {paceLabel}
        showTable={false}
      />
    </section>
  {/if}

  <ActivityCharts
    {zones}
    measuredCount={measured.length}
    {laps}
    {paceLabel}
    {isSwimming}
    {lapsAreDerived}
  />

  <p class="detail-note muted">
    This activity is published in full by explicit owner decision. Other
    activities remain on the sanitized public projection.
  </p>
</article>

<style>
  .grapher-detail {
    display: grid;
    gap: 1.25rem;
    padding: 1.25rem;
  }
  .back-link {
    font-size: 0.85rem;
    font-weight: 700;
  }
  .detail-hero {
    display: flex;
    justify-content: space-between;
    gap: 2rem;
    align-items: end;
    border-bottom: 1px solid var(--border);
    padding: 0.5rem 0 1.5rem;
  }
  .kicker {
    margin: 0 0 0.45rem;
    color: var(--accent);
    font-size: 0.66rem;
    font-weight: 750;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  h1,
  h2 {
    margin: 0;
    font-family: Georgia, serif;
    font-weight: 400;
    letter-spacing: -0.05em;
  }
  h1 {
    max-width: 14ch;
    font-size: clamp(2.5rem, 7vw, 5.5rem);
    line-height: 0.92;
  }
  h2 {
    font-size: 1.35rem;
  }
  .trace-count {
    display: grid;
    color: var(--accent);
    text-align: right;
  }
  .trace-count strong {
    font:
      3rem Georgia,
      serif;
  }
  .trace-count span,
  .panel-heading > span {
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .panel {
    min-width: 0;
    padding: 1.25rem;
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .panel-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
  }
  .map {
    height: 25rem;
  }
  .metric-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    border: 1px solid var(--border);
  }
  .metric-grid div {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
    padding: 0.9rem;
    border-right: 1px solid var(--border);
  }
  .metric-grid div:last-child {
    border-right: 0;
  }
  .metric-grid span {
    color: var(--text-muted);
    font-size: 0.68rem;
  }
  .metric-grid strong {
    font-size: 1rem;
  }
  .detail-note {
    margin: 0;
    font-size: 0.82rem;
  }
  @media (max-width: 1024px) {
    .metric-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .metric-grid div:nth-child(3) {
      border-right: 0;
    }
  }
  @media (max-width: 640px) {
    .detail-hero {
      align-items: start;
      flex-direction: column;
    }
    .trace-count {
      text-align: left;
    }
    .metric-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .metric-grid div:nth-child(3) {
      border-right: 1px solid var(--border);
    }
    .metric-grid div:nth-child(even) {
      border-right: 0;
    }
    .map {
      height: 20rem;
    }
    .panel-heading {
      align-items: start;
      flex-direction: column;
    }
  }
</style>
