<script lang="ts">
  // Almanac's Today: the prototype's broadsheet page drawn from the real
  // day's records — masthead, ruled three-column day (figures, activities,
  // sleep), briefing with a drop cap, media ledger. It implements the same
  // TodayThemeProps contract as Grapher's composition and reuses the shared
  // ring shaping (activityRings/ringShape); it never re-derives its logic.
  import type { TodayThemeProps } from "../../view-contracts/today-view";
  import type { ActivityRing } from "../../view-contracts/daily-view";
  import {
    formatDistance,
    formatHr,
    formatHumanDuration,
    formatMetricValue,
    formatPace,
  } from "../../format/format";
  import { sportLabel } from "../../domain/sport";
  import { activityRings, ringShape } from "../components/RingGauge";
  import MediaUpdateList from "../components/MediaUpdateList.svelte";
  import Masthead from "./Masthead.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import Figure from "./Figure.svelte";
  import DropCap from "./DropCap.svelte";
  import Ledger from "./Ledger.svelte";
  import {
    briefingLede,
    clockTime,
    dateline,
    figureGoal,
    figureNote,
    figureNumber,
    volumeLine,
  } from "./today";

  let {
    day,
    unavailableSections = [],
    dRow,
    mainNight,
    acts,
    mediaEvents,
    mediaUpdates,
    theme,
    controls,
    onOpenActivity,
    onOpenMedia,
  }: TodayThemeProps = $props();

  // One canonical ring composition, shared with Grapher's gauge.
  const rings = $derived<ActivityRing[]>(
    dRow?.ring ? activityRings(dRow.ring) : [],
  );

  const figures = $derived(
    rings.map((ring) => {
      const shape = ringShape(ring);
      return {
        ring,
        shape,
        value: figureNumber(ring.value),
        goal: figureGoal(ring, shape.mode),
        note: figureNote(ring, shape.mode, Math.round(shape.pct)),
      };
    }),
  );

  const hasMedia = $derived(mediaEvents.length > 0 || mediaUpdates.length > 0);
  const lede = $derived(
    briefingLede({
      rings,
      mainNight,
      sessions: acts.length,
      mediaRecords: mediaEvents.length + mediaUpdates.length,
    }),
  );

  // The night's recorded stages, largest-to-deepest order like the record.
  const stages = $derived(
    mainNight
      ? [
          { key: "Awake", s: mainNight.awake_s, color: "var(--sleep-awake)" },
          { key: "REM", s: mainNight.rem_s, color: "var(--sleep-rem)" },
          { key: "Core", s: mainNight.core_s, color: "var(--sleep-core)" },
          { key: "Deep", s: mainNight.deep_s, color: "var(--sleep-deep)" },
        ].filter((stage) => stage.s > 0)
      : [],
  );

  const stageLegend = $derived(
    stages
      .map((stage) => `${stage.key} ${formatHumanDuration(stage.s)}`)
      .join(" · "),
  );

  function sessionMeta(activity: (typeof acts)[number]): string {
    const pace = formatPace(activity.avg_pace_s_per_km);
    const hr = formatHr(activity.avg_hr);
    return [
      formatDistance(activity.distance_m),
      formatHumanDuration(activity.duration_s ?? activity.moving_time_s),
      pace === "—" ? null : `pace ${pace}`,
      hr === "—" ? null : `avg ${hr} hr`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
</script>

<section class="almanac-today" data-theme={theme} aria-label="Today">
  <Masthead
    kicker={volumeLine(day)}
    title="The Iroha Daily"
    dateline={dateline(day)}
  />
  {#if controls}<div class="today-controls">{@render controls()}</div>{/if}
  <Rule variant="double" />

  <div class="cols">
    <RuledSection label="The day in figures">
      {#if unavailableSections.includes("daily")}
        <p class="note">Activity rings unavailable for this day.</p>
      {:else}
        {#each figures as figure (figure.ring.label)}
          <Figure
            label={figure.ring.label}
            value={figure.value}
            goal={figure.goal}
            note={figure.note}
            pct={figure.shape.mode === "none" ? undefined : figure.shape.pct}
            color={figure.ring.color}
          />
        {/each}
      {/if}
      {#if dRow?.steps != null}
        <Figure
          label="Steps"
          value={formatMetricValue(dRow.steps, "count")}
          goal={dRow.distance_km != null && dRow.distance_km > 0
            ? formatDistance(dRow.distance_km * 1000)
            : undefined}
        />
      {/if}
    </RuledSection>

    <RuledSection label="Activities">
      {#if unavailableSections.includes("activities")}
        <p class="note">Activity sessions unavailable for this day.</p>
      {:else if acts.length}
        {#each acts as activity (activity.id)}
          <button
            type="button"
            class="session"
            onclick={() => onOpenActivity(activity.id)}
          >
            <span class="session-line">
              <span class="session-title">
                {activity.title || sportLabel(activity.sport_type)}
              </span>
              <span class="session-at">
                {clockTime(activity.started_at, activity.timezone)}
              </span>
            </span>
            <span class="session-meta">{sessionMeta(activity)}</span>
          </button>
        {/each}
      {:else}
        <p class="note">No activity sessions recorded for this day.</p>
      {/if}
    </RuledSection>

    <RuledSection label="Sleep">
      {#if mainNight}
        <p class="subhead">{formatHumanDuration(mainNight.asleep_s)} asleep</p>
        <p class="meta">
          {clockTime(mainNight.started_at)} → {clockTime(mainNight.ended_at)}
          · {Math.round(mainNight.efficiency * 100)}% efficiency
        </p>
        {#if stages.length}
          <div class="stg" aria-hidden="true">
            {#each stages as stage}
              <i
                style={`width:${(stage.s / mainNight.time_in_bed_s) * 100}%;background:${stage.color}`}
              ></i>
            {/each}
          </div>
          <p class="legend">{stageLegend}</p>
        {/if}
      {:else if unavailableSections.includes("sleep")}
        <p class="note">Sleep session unavailable for this day.</p>
      {:else}
        <p class="note">No sleep session recorded for this day.</p>
      {/if}
    </RuledSection>
  </div>

  <div class="two">
    <RuledSection label="Briefing">
      {#if lede}
        <DropCap text={lede} />
      {:else}
        <p class="note">Nothing recorded to brief for this day.</p>
      {/if}
    </RuledSection>

    <RuledSection label="Media ledger">
      {#if mediaEvents.length}
        <Ledger events={mediaEvents} {onOpenMedia} />
      {:else if hasMedia}
        <p class="note">No exact media sessions recorded for this day.</p>
      {:else if unavailableSections.includes("media")}
        <p class="note">Media sessions unavailable for this day.</p>
      {:else}
        <p class="note">No media records for this day.</p>
      {/if}
      {#if mediaUpdates.length}
        <h3 class="updates-label">Dated provider updates</h3>
        <MediaUpdateList updates={mediaUpdates} {onOpenMedia} />
      {/if}
    </RuledSection>
  </div>
</section>

<style>
  .almanac-today {
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
    padding: var(--space-3) 0 var(--space-6);
  }
  .today-controls {
    display: flex;
    justify-content: center;
    padding-block-end: var(--space-3);
  }
  .cols {
    display: grid;
    grid-template-columns: 1.25fr 1fr 1fr;
    margin-block-start: var(--space-4);
    min-width: 0;
  }
  .cols > :global(.ruled-section) {
    padding: 0 var(--space-4);
    border-inline-start: 1px solid var(--almanac-rule-soft);
    min-inline-size: 0;
  }
  .cols > :global(.ruled-section:first-child) {
    padding-inline-start: 0;
    border-inline-start: 0;
  }
  .cols > :global(.ruled-section:last-child) {
    padding-inline-end: 0;
  }
  .two {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 0 var(--space-6);
    margin-block-start: var(--space-5);
    min-width: 0;
  }
  .subhead {
    margin: 0 0 var(--space-1);
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
    color: var(--almanac-ink);
  }
  .meta {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .stg {
    display: flex;
    height: 14px;
    margin: var(--space-2) 0;
    background: var(--almanac-rule-soft);
  }
  .stg i {
    display: block;
  }
  .legend {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .session {
    display: grid;
    gap: 0.15rem;
    width: 100%;
    margin: 0 0 var(--space-2);
    padding: var(--space-2) 0;
    border: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }
  .session:hover .session-title {
    color: var(--almanac-accent);
  }
  .session:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .session-line {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
  }
  .session-title {
    font-weight: 700;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .session-at {
    margin-inline-start: auto;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .session-meta {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    overflow-wrap: anywhere;
  }
  .updates-label {
    margin: var(--space-3) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .note {
    margin: var(--space-2) 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  @media (max-width: 768px) {
    .cols,
    .two {
      grid-template-columns: 1fr;
    }
    .cols > :global(.ruled-section) {
      padding: var(--space-3) 0;
      border-inline-start: 0;
      border-block-start: 1px solid var(--almanac-rule-soft);
    }
    .cols > :global(.ruled-section:first-child) {
      border-block-start: 0;
      padding-block-start: 0;
    }
  }
</style>
