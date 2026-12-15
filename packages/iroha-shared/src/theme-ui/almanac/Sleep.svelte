<script lang="ts">
  // Almanac's Night: the cockpit's sleep overview drawn as a broadsheet
  // page — a masthead nameplate, the period controls under the double rule,
  // a ruled stat row of serif figures, the shared aggregate rhythm chart,
  // and the night-by-night ledger as a ruled table. It implements the same
  // SleepThemeProps contract as Grapher's composition and renders its
  // summaries, charts and states from the same shared pieces — the
  // sleep-view shaping, the aggregate chart component, BarChart, MetricTable
  // and EmptyNote; it never re-derives Grapher's logic.
  import type { SleepThemeProps } from "../../view-contracts/sleep-view";
  import type { SleepSession } from "../../domain/sleep";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import {
    NIGHT_CHART_MIN_POINTS,
    hasRecordedNights,
    reversedSessions,
    sleepEmptyNotes,
    sleepPrimaryMetric,
    sleepSecondaryItems,
    sleepShortSeriesSummary,
    sleepStageSplits,
  } from "../components/sleep-view";
  import type { StatFigureData } from "./StatRow.svelte";
  import BarChart from "../components/BarChart.svelte";
  import RetryNotice from "../components/RetryNotice.svelte";
  import SleepAggregateChart from "../components/SleepAggregateChart.svelte";
  import Masthead from "./Masthead.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";
  import { formatDateOnly, formatDuration } from "../../format/format";

  let {
    sessions,
    selected,
    sessionsLoading = false,
    sessionsReady = false,
    sessionsError = null,
    recordsScope = "",
    onRetrySessions,
    averageAsleep,
    averageEfficiency,
    onOpenDetail,
    sleepSummary = null,
    rollupBuckets = [],
    rollupGranularity = "year",
    rollupScope = "",
    theme,
    children,
  }: SleepThemeProps = $props();

  const chartSessions = $derived(reversedSessions(sessions));
  let recordsPanel = $state<HTMLElement>();

  const recordedNights = $derived(
    hasRecordedNights(sessions, averageAsleep, sleepSummary),
  );

  // The same figures Grapher's focal band shows, set as ruled serif
  // figures: the primary average first, then the band's secondary items in
  // their order — efficiency, recorded sessions, stage splits.
  const primaryMetric = $derived(
    sleepPrimaryMetric(averageAsleep, sleepSummary),
  );
  const stageSplits = $derived(sleepStageSplits(sleepSummary));
  const secondaryItems = $derived(
    sleepSecondaryItems(averageEfficiency, sleepSummary, stageSplits),
  );

  const figures = $derived.by<StatFigureData[]>(() => {
    const list: StatFigureData[] = [
      {
        key: "average-asleep",
        label: primaryMetric.label,
        value: primaryMetric.value,
        sub: primaryMetric.detail,
      },
    ];
    for (const [index, item] of secondaryItems.entries()) {
      list.push({
        key: `secondary-${index}`,
        label: item.label,
        value: item.value,
        sub: item.detail,
      });
    }
    return list;
  });

  const emptyNotes = $derived(
    sleepEmptyNotes(averageAsleep, averageEfficiency, sleepSummary),
  );

  const shortSeriesSummary = $derived(
    sleepShortSeriesSummary(chartSessions),
  );
</script>

<section
  class="almanac-night"
  data-theme={theme}
  aria-label="Night"
  data-composition="almanac-sleep"
>
  <Masthead kicker="Recovery and sleep sessions" title="Night" />
  {#if children}<div class="night-controls">{@render children()}</div>{/if}
  <Rule variant="double" />

  {#if recordedNights}
    <div class="night-figures">
      <!-- The stage splits' durations ("Deep 2:00:00") run long: the row
           takes the smaller figure pair, like the run tab's five columns. -->
      <StatRow ariaLabel="Sleep summary" figures={figures} longValues />
      {#if emptyNotes.length}
        <p class="note">{emptyNotes.join(" · ")}</p>
      {/if}
    </div>
  {:else}
    <RuledSection label="Sleep summary">
      <EmptyNote
        text={emptyNotes.length
          ? emptyNotes.join(" · ")
          : "No sleep sessions recorded"}
      />
    </RuledSection>
  {/if}

  {#if rollupBuckets.length}
    <div class="night-rollup">
      <SleepAggregateChart
        buckets={rollupBuckets}
        granularity={rollupGranularity}
        scope={rollupScope}
        {theme}
      />
    </div>
  {:else if sessions.length}
    <RuledSection label="Asleep time by night">
      {#if chartSessions.length >= NIGHT_CHART_MIN_POINTS}
        <BarChart
          categories={chartSessions.map((session) =>
            formatDateOnly(session.wake_date),
          )}
          primary={{
            name: "Asleep",
            values: chartSessions.map((session) => session.asleep_s),
            colors: chartSessions.map((session) =>
              session.is_main_sleep ? "var(--accent)" : "var(--accent-2)",
            ),
            formatter: (value) => formatDuration(value),
          }}
          onBarClick={(index) => {
            const session = chartSessions[index];
            if (session) onOpenDetail(session);
          }}
        />
      {:else}
        <EmptyNote text={shortSeriesSummary} />
      {/if}
    </RuledSection>
  {/if}

  <section
    class="session-table-region"
    aria-label="Sleep session read state"
    tabindex="-1"
    bind:this={recordsPanel}
  >
    <RuledSection label="Night by night">
      {#if recordsScope}<p class="meta">{recordsScope}</p>{/if}

      {#if sessionsError && onRetrySessions}
        <RetryNotice
          message={`Could not load sleep sessions: ${sessionsError}`}
          retryLabel="Retry sleep sessions"
          onRetry={onRetrySessions}
          focusTarget={recordsPanel}
        />
      {/if}
      {#if sessionsLoading}
        <p class="status-note" role="status">
          {sessionsReady
            ? "Updating sleep sessions…"
            : "Loading sleep sessions…"}
        </p>
      {/if}

      {#if sessionsReady && !sessionsLoading && !sessionsError && !sessions.length}
        <EmptyNote text="No sleep sessions in this observed scope." />
      {:else if sessions.length}
        <MetricTable
          ariaLabel="Sleep session records"
          scrollLabel="Night exact sleep records"
          caption="Sleep session records"
          minWidth="38rem"
          nowrap
          numericAlign
          dense
        >
          <thead>
            <tr>
              <th>Date</th>
              <th>Asleep</th>
              <th>In bed</th>
              <th>Efficiency</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {#each sessions as session (session.id)}
              <tr
                class="session-row"
                role="link"
                tabindex="0"
                onclick={() => onOpenDetail(session)}
                onkeydown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpenDetail(session);
                  }
                }}
              >
                <td>{formatDateOnly(session.wake_date)}</td>
                <td>{formatDuration(session.asleep_s)}</td>
                <td>{formatDuration(session.time_in_bed_s)}</td>
                <td>{Math.round(session.efficiency * 100)}%</td>
                <td>{session.is_main_sleep ? "Main sleep" : "Nap"}</td>
              </tr>
            {/each}
          </tbody>
        </MetricTable>
      {/if}
    </RuledSection>
  </section>

  {#if selected}
    <aside class="selected-note">
      <p class="kicker">Selected session</p>
      <strong>
        {formatDateOnly(selected.wake_date)} · {formatDuration(
          selected.asleep_s,
        )} asleep
      </strong>
      <span>Open the standard detail view for stage-level inspection.</span>
    </aside>
  {/if}
</section>

<style>
  .almanac-night {
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
    padding-block-end: var(--space-6);
    /* This composition's own pieces read the language's tokens directly,
       but the shared controls and tables it hosts (the period toolbar,
       the exact-values ledger) paint through app.css's generic
       --border/--text-muted. Scoping the pair to this root re-voices them
       in the hairline rule and muted ink — and only here: a root-level
       remap would recolour the public archive's fallback marks too, so
       the mapping never leaves the composition. */
    --border: var(--almanac-rule-soft);
    --text-muted: var(--almanac-ink-muted);
  }
  .night-controls {
    /* The period controls and their read states sit between the nameplate
       and the double rule, the way the prototype's page carries its tools.
       The shared scope summary's own label is repeated by this page's
       figures, and the plain observed/available lines read as stray notes
       under the ruled page — the same dress-down Grapher's focal band
       applies to its controls. */
    padding-block-end: var(--space-3);
  }
  .night-controls
    :global(
      section[aria-label="Sleep totals read state"] > p:not([role="status"])
    ),
  .night-controls :global(.sleep-scope-summary .scope-label) {
    display: none;
  }
  .night-figures {
    padding-block: var(--space-4);
  }
  .night-rollup {
    margin-block-start: var(--space-4);
    min-width: 0;
  }
  /* The aggregate chart is the shared component with its panel frame; on
     the paper the frame reads as a hairline-ruled panel, not a Grapher
     tile: the soft rule for its rim, and the paper it already sits on. */
  .night-rollup :global(.panel-frame) {
    border-color: var(--almanac-rule-soft);
    background: var(--almanac-paper);
  }
  .note,
  .meta {
    margin: var(--space-2) 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .status-note {
    margin: 0;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-label);
  }
  .session-table-region {
    min-width: 0;
    margin-block-start: var(--space-4);
  }
  .session-row {
    cursor: pointer;
    transition: background-color var(--motion-micro);
  }
  .session-row:hover {
    background: color-mix(
      in srgb,
      var(--almanac-accent) 8%,
      var(--almanac-paper)
    );
  }
  .session-row:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: -2px;
  }
  .selected-note {
    display: grid;
    gap: var(--space-1);
    margin-block-start: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-inline-start: 3px solid var(--almanac-accent);
  }
  .selected-note .kicker {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .selected-note strong {
    font-size: var(--almanac-type-subhead);
  }
  .selected-note span {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
</style>
