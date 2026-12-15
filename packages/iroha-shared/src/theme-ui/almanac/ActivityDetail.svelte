<script lang="ts">
  // Almanac's activity detail: the record as an almanac entry — a
  // small-caps kicker over the serif title, the session summary as a ruled
  // row of figures, the page's own route/charts panels between summary and
  // laps (indoor records read their laps first), and the exact record's
  // evidence as ruled figures. It implements the same view contract as
  // Grapher's ActivityDetail composition — identical props, the same
  // lap-panel order, the same labels and values — reuses the shared formatters,
  // source badge, lap chart, splits table and the shared display derivations
  // both compositions read, and derives nothing the page has not already
  // decided: the indoor verdict, the distance fallback and the laps arrive
  // as props.
  import type { Snippet } from "svelte";
  import type {
    Activity,
    Lap,
    RoutePoint,
    SamplingPoint,
  } from "../../domain/activity";
  import SourceBadge from "../../components/SourceBadge.svelte";
  import { formatDate } from "../../format/format";
  import { isSwimming, sportColor, sportLabel } from "../../domain/sport";
  import { sourceBrand } from "../../domain/source";
  import {
    activityEvidenceItems,
    activityMissingNote,
    activitySummaryItems,
  } from "../components/activity-detail-figures";
  import ActivityLapsPanel from "./ActivityLapsPanel.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";

  const DASH = "—";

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

  const headingId = $props.id();

  const swimming = $derived(isSwimming(activity.sport_type));
  // The page owns the indoor verdict (a route line needs two finite GPS
  // fixes); this composition only renders it, so the stamp, the laps-first
  // order and the sample chart cannot disagree about the same record.
  const sourceLabel = $derived(sourceBrand(activity.source_kind).label);
  // The summary's ruled figures read the shared items' helper: the primary
  // distance (or duration) plus the record's own stats, with a figure the
  // record cannot support (its value would read "—") dropped instead of
  // printed — a dash belongs to the evidence row, where it says "the page
  // has not read this stream yet".
  const summary = $derived(
    activitySummaryItems({ activity, derivedDistanceM, swimming, sourceLabel })
      .filter((item) => item.value !== DASH)
      .map((item) => ({
        key: item.label,
        label: item.label,
        value: item.value,
        sub: item.detail,
      })),
  );
  const evidence = $derived(
    activityEvidenceItems({
      activity,
      samplesReady,
      sampleCount: samplings.length,
      routeReady,
      routeCount: route.length,
    }).map((item) => ({ key: item.label, label: item.label, value: item.value })),
  );
  const note = $derived(activityMissingNote(activity));
</script>

<article
  class="almanac-activity-detail"
  data-composition="almanac-activity-detail"
  style={`--activity-accent: ${sportColor(activity.sport_type)}`}
  aria-labelledby={headingId}
>
  <header class="detail-head">
    <p class="kicker">Motion / record detail</p>
    <h1 id={headingId}>
      {activity.title || sportLabel(activity.sport_type)}
    </h1>
    <p class="dateline">
      {formatDate(activity.started_at, activity.timezone)} · {sportLabel(
        activity.sport_type,
      )}
    </p>
    <div class="head-badges">
      {#if indoor}
        <span
          class="indoor-stamp"
          title="No GPS route: this record reads its own samples"
        >
          Indoor
        </span>
      {/if}
      <SourceBadge source={activity.source_kind} />
    </div>
  </header>
  <Rule variant="double" />

  <RuledSection label="Session summary">
    <StatRow figures={summary} ariaLabel="Session summary figures" columns={4} />
    {#if note}<p class="note">{note}</p>{/if}
  </RuledSection>

  {#if indoor && laps.length}<ActivityLapsPanel {laps} {lapsDerived} {indoor} {swimming} />{/if}

  {@render children?.()}

  {#if !indoor && laps.length}<ActivityLapsPanel {laps} {lapsDerived} {indoor} {swimming} />{/if}

  <RuledSection label="Exact record">
    <p class="panel-meta">Source measurements</p>
    <StatRow figures={evidence} ariaLabel="Exact record figures" columns={4} />
  </RuledSection>
</article>

<style>
  .almanac-activity-detail {
    /* The composition paints the paper for everything inside it — including
       the page's own route and chart panels, which arrive through the
       children snippet and read the generic surface tokens. Scoping the
       generic tokens to the composition's subtree (never the document) is
       what styles those shared components through Almanac's tokens: the
       panels resolve to paper, hairlines and ink, flat, with no card
       shadow. Under Grapher this block never renders. */
    --surface: var(--almanac-paper);
    --surface-2: color-mix(
      in srgb,
      var(--almanac-rule-soft) 40%,
      var(--almanac-paper)
    );
    --border: var(--almanac-rule-soft);
    --text: var(--almanac-ink);
    --text-muted: var(--almanac-ink-muted);
    /* An explicit minmax(0, 1fr) track: without it the implicit auto track
       sizes to the widest item's min-content, and an ECharts canvas holding
       a stale inline pixel width pins the whole document to that width
       instead of the phone's. */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-section);
    min-width: 0;
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }

  .almanac-activity-detail > * {
    min-width: 0;
  }

  h1,
  p {
    margin: 0;
  }

  .kicker {
    margin-bottom: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }

  h1 {
    max-width: 22ch;
    font-size: var(--almanac-type-headline);
    font-weight: 700;
    line-height: 1.15;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }

  .dateline {
    margin-top: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-label);
    font-variant-numeric: tabular-nums;
  }

  .detail-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    align-items: end;
    min-width: 0;
  }

  .head-badges {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* The indoor marker reads as a small-caps stamp on the paper: a hairline
     box in the activity's own accent, not Grapher's tinted pill. */
  .indoor-stamp {
    display: inline-flex;
    align-items: center;
    min-height: 1.7rem;
    padding: 0.2rem 0.55rem;
    border: 1px solid color-mix(
      in srgb,
      var(--activity-accent) 45%,
      var(--almanac-rule-soft)
    );
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  /* The muted provenance line under a ruled section's label. */
  .panel-meta {
    margin: calc(-1 * var(--space-1)) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .note {
    margin: var(--space-2) 0 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
</style>
