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
  import PanelFrame from "../../components/PanelFrame.svelte";
  import SourceBadge from "../../components/SourceBadge.svelte";
  import ActivityLapsPanel from "./ActivityLapsPanel.svelte";
  import { formatDate } from "../../format/format";
  import { isSwimming, sportColor, sportLabel } from "../../domain/sport";
  import { sourceBrand } from "../../domain/source";
  import {
    activityEvidenceItems,
    activityMissingNote,
    activitySummaryItems,
  } from "../components/activity-detail-figures";

  let {
    activity,
    derivedDistanceM,
    route,
    samplings,
    laps,
    routeReady = true,
    indoor,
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
    indoor: boolean;
    samplesReady?: boolean;
    lapsDerived?: boolean;
    children?: Snippet;
  } = $props();

  const swimming = $derived(isSwimming(activity.sport_type));
  // The page owns the indoor verdict (a route line needs two finite GPS
  // fixes); this composition only renders it, so the badge, the laps-first
  // order and the sample chart cannot disagree about the same record.
  const sourceLabel = $derived(sourceBrand(activity.source_kind).label);
  // The summary and evidence read the one shared derivation, so Almanac's
  // composition of the same record cannot disagree with what renders here.
  const summaryItems = $derived(
    activitySummaryItems({ activity, derivedDistanceM, swimming, sourceLabel }),
  );
  const primaryMetric = $derived<FocalPrimaryMetric>(
    summaryItems.length > 0
      ? {
          label: summaryItems[0].label,
          value: summaryItems[0].value,
          detail: summaryItems[0].detail,
        }
      : { label: "Duration", value: "—" },
  );
  const secondaryItems = $derived<FocalSecondaryItem[]>(
    summaryItems.slice(1),
  );

  const emptyNote = $derived(activityMissingNote(activity));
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
    <ActivityLapsPanel {laps} {lapsDerived} {indoor} {swimming} />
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
        {#each activityEvidenceItems({
          activity,
          samplesReady,
          sampleCount: samplings.length,
          routeReady,
          routeCount: route.length,
        }) as item (item.label)}
          <div>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        {/each}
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
