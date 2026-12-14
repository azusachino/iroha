<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    Activity,
    Lap,
    RoutePoint,
    SamplingPoint,
  } from "../../domain/activity";
  import FocalBand, {
    type FocalPrimaryMetric,
    type FocalSecondaryItem,
  } from "../../components/FocalBand.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import SourceBadge from "../../components/SourceBadge.svelte";
  import LapChart from "../components/LapChart.svelte";
  import {
    formatDate,
    formatDistance,
    formatDuration,
    formatHr,
    formatPace,
    formatSwimmingPace,
  } from "../../format/format";
  import { isSwimming, sportColor, sportLabel } from "../../domain/sport";
  import { sourceBrand } from "../../domain/source";

  let {
    activity,
    derivedDistanceM,
    route,
    samplings,
    laps,
    routeReady = true,
    samplesReady = true,
    lapsDerived = false,
    children,
  }: {
    activity: Activity;
    derivedDistanceM?: number;
    route: RoutePoint[];
    samplings: SamplingPoint[];
    laps: Lap[];
    routeReady?: boolean;
    samplesReady?: boolean;
    lapsDerived?: boolean;
    children?: Snippet;
  } = $props();

  const swimming = $derived(isSwimming(activity.sport_type));
  // A routeless record has no GPS geometry to show: the page reads the run's
  // own samples instead. Until the route stream resolves, indoor is unknown.
  const indoor = $derived(routeReady && route.length === 0);
  const sourceLabel = $derived(sourceBrand(activity.source_kind).label);
  const distance = $derived(activity.distance_m ?? derivedDistanceM);
  const paceValue = $derived(
    swimming
      ? formatSwimmingPace(distance, activity.duration_s)
      : formatPace(activity.avg_pace_s_per_km),
  );

  const primaryMetric = $derived<FocalPrimaryMetric>(
    distance != null
      ? {
          label: "Distance",
          value: formatDistance(distance),
          detail:
            activity.duration_s != null
              ? `${formatDuration(activity.duration_s)} total duration`
              : undefined,
        }
      : {
          label: "Duration",
          value: formatDuration(activity.duration_s),
        },
  );

  const secondaryItems = $derived.by<FocalSecondaryItem[]>(() => {
    const items: FocalSecondaryItem[] = [];
    if (activity.duration_s != null) {
      items.push({
        label: "Elapsed time",
        value: formatDuration(activity.duration_s),
      });
    }
    if (activity.moving_time_s != null) {
      items.push({
        label: "Moving time",
        value: formatDuration(activity.moving_time_s),
      });
    }
    if (paceValue !== "—") {
      items.push({
        label: swimming ? "Pace / 100m" : "Average pace",
        value: paceValue,
      });
    }
    if (activity.avg_hr != null) {
      items.push({
        label: "Average HR",
        value: formatHr(activity.avg_hr),
      });
    }
    if (activity.max_hr != null) {
      items.push({
        label: "Max HR",
        value: formatHr(activity.max_hr),
      });
    }
    if (
      items.length < 3 &&
      activity.elevation_gain_m != null &&
      activity.elevation_gain_m > 0
    ) {
      items.push({
        label: "Elevation",
        value: formatDistance(activity.elevation_gain_m),
      });
    }
    items.push({ label: "Source", value: sourceLabel });
    return items;
  });

  const emptyNote = $derived.by(() => {
    const missing: string[] = [];
    if (activity.avg_hr == null) missing.push("Average HR unavailable");
    if (activity.elevation_gain_m == null)
      missing.push("Elevation unavailable");
    return missing.length ? missing.join(" · ") : undefined;
  });
</script>

<article
  class="grapher-detail"
  style={`--activity-accent: ${sportColor(activity.sport_type)}`}
  aria-labelledby="grapher-detail-title"
>
  <header class="detail-header">
    <div>
      <p class="kicker">Motion / record detail</p>
      <h1 id="grapher-detail-title">
        {activity.title || sportLabel(activity.sport_type)}
      </h1>
      <p class="detail-meta">
        {formatDate(activity.started_at, activity.timezone)} · {sportLabel(
          activity.sport_type,
        )}
      </p>
    </div>
    <div class="header-badges">
      {#if indoor}
        <span
          class="indoor-badge"
          title="No GPS route: this record reads its own samples"
        >
          Indoor
        </span>
      {/if}
      <SourceBadge source={activity.source_kind} />
    </div>
  </header>

  <FocalBand
    heading="Session summary"
    primary={primaryMetric}
    secondary={statsGrid}
    empty={emptyNote}
  />

  {#snippet statsGrid()}
    <dl class="stats-grid">
      {#each secondaryItems as item (item.label)}
        <div>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      {/each}
    </dl>
  {/snippet}

  {#snippet lapsPanel()}
    <PanelFrame title="Lap chart">
      {#snippet meta()}
        <span>
          {lapsDerived
            ? indoor
              ? "Sample-derived intervals"
              : "Route-derived intervals"
            : "Measured intervals"}
        </span>
      {/snippet}
      <LapChart {laps} {swimming} />
      <MetricTable
        ariaLabel="Activity laps"
        caption="Recorded lap splits"
        minWidth="28rem"
        nowrap
        numericAlign
        dense
      >
        <thead>
          <tr>
            <th>Lap</th>
            <th>Distance</th>
            <th>Duration</th>
            <th>Pace</th>
            <th>Avg HR</th>
          </tr>
        </thead>
        <tbody>
          {#each laps as lap (lap.id)}
            <tr>
              <td>{lap.lap_no}</td>
              <td>{formatDistance(lap.distance_m)}</td>
              <td>{formatDuration(lap.duration_s)}</td>
              <td>{formatPace(lap.avg_pace_s_per_km)}</td>
              <td>{formatHr(lap.avg_hr)}</td>
            </tr>
          {/each}
        </tbody>
      </MetricTable>
    </PanelFrame>
  {/snippet}

  {#if indoor && laps.length}{@render lapsPanel()}{/if}

  {@render children?.()}

  {#if !indoor && laps.length}{@render lapsPanel()}{/if}

  <div class="evidence-grid">
    <PanelFrame title="Exact record">
      {#snippet meta()}
        <span>Source measurements</span>
      {/snippet}
      <dl>
        <div>
          <dt>Samples</dt>
          <dd>{samplesReady ? samplings.length : "—"}</dd>
        </div>
        <div>
          <dt>Moving time</dt>
          <dd>{formatDuration(activity.moving_time_s)}</dd>
        </div>
        <div>
          <dt>Maximum HR</dt>
          <dd>{formatHr(activity.max_hr)}</dd>
        </div>
        <div>
          <dt>Route points</dt>
          <dd>{routeReady ? route.length : "—"}</dd>
        </div>
      </dl>
    </PanelFrame>
  </div>
</article>

<style>
  .grapher-detail {
    --accent: var(--activity-accent);
    display: grid;
    /* An explicit minmax(0, 1fr) track: without it the implicit auto track
       sizes to the widest item's min-content, and an ECharts canvas holding
       a stale inline pixel width (e.g. after a 1280px → 390px viewport
       change, before its ResizeObserver fires) pins the whole document to
       that width instead of the phone's. */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-section);
    min-width: 0;
  }

  .grapher-detail > * {
    min-width: 0;
  }

  h1,
  p {
    margin: 0;
  }

  h1 {
    max-width: 18ch;
    font-size: var(--grapher-utility-title-size, var(--type-display));
    letter-spacing: -0.03em;
    line-height: 1.1;
  }

  .kicker {
    margin-bottom: var(--space-1);
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .detail-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-4);
    align-items: end;
    border-bottom: 1px solid var(--border);
    padding-bottom: var(--space-5);
  }

  .detail-meta {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--type-label);
  }

  .header-badges {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* Summary tiles size to their content: a compact multi-column stats grid
     beside the distance card instead of a tall stretched column, so the
     laps panel sits higher on the page. 6.5rem keeps two columns inside
     the focal band's one-third stats card (its inner width is ~17rem). */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: var(--space-3) var(--space-4);
    margin: 0;
    align-content: center;
  }

  .stats-grid dt {
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .stats-grid dd {
    margin: var(--space-1) 0 0;
    font-size: var(--type-title-small);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .indoor-badge {
    display: inline-flex;
    width: fit-content;
    align-items: center;
    min-height: 1.7rem;
    padding: 0.2rem 0.55rem;
    border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--border));
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    color: var(--text);
    font-size: 0.75rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .evidence-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-grid);
  }

  dt {
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin: 0;
  }

  dd {
    margin: var(--space-1) 0 0;
    font-size: var(--type-body);
    font-variant-numeric: tabular-nums;
  }
</style>
