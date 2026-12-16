<script lang="ts">
  // Almanac's Daily: the Patterns page as an almanac sheet — the nameplate
  // over the host's scope controls, a ruled aggregation band, the latest
  // day's rings (the DailyRings block), and the period series as a ruled
  // summary row, the shared bar chart and the compare-signals table. It
  // implements the same DailyThemeProps contract as Grapher's composition,
  // reuses the shared charts, table and drill control, and never re-derives
  // data: the wording, like the summary figures and the short-series note,
  // comes from the shared Daily helpers, and the sections, controls, tables
  // and notes keep Grapher's accessible names so the page reads the same in
  // either language.
  import type { DailyThemeProps } from "../../view-contracts/daily-view";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import BarChart from "../components/BarChart.svelte";
  import PeriodDrill from "../components/PeriodDrill.svelte";
  import {
    axisLabel,
    figureValue,
    ringsHeroEmptyNote,
    shortSeriesSummary,
    summaryFigures,
  } from "../components/daily-view-helpers";
  import Masthead from "./Masthead.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";
  import DailyRings from "./DailyRings.svelte";

  const SERIES_CHART_MIN_POINTS = 3;

  let {
    section = "all",
    seriesAvailable = true,
    chrono,
    gran,
    onGran,
    onDrillIndex,
    onDrillPeriod,
    ringData,
    latestRingDay,
    theme,
    children,
  }: DailyThemeProps = $props();

  const drillable = $derived(gran !== "day");
  const shortSeries = $derived(chrono.length < SERIES_CHART_MIN_POINTS);
  const summary = $derived(summaryFigures(chrono, gran));
</script>

<section
  class="almanac-daily"
  data-theme={theme}
  data-composition="almanac-daily"
  aria-label={section === "controls"
    ? "Pattern controls"
    : section === "rings"
      ? "Latest pattern rings"
      : section === "series"
        ? "Pattern evidence"
        : "Daily patterns"}
>
  {#if section === "all" || section === "controls"}
    <Masthead kicker="The Iroha Almanac" title="Patterns" />
    <p class="standfirst">
      Choose a time scale, compare the signals, and inspect the underlying
      periods.
    </p>
    <Rule variant="double" />

    {@render children?.()}

    <div class="controls">
      <span class="controls-label">Aggregation</span>
      {#each ["day", "month", "year"] as option}
        <button
          type="button"
          class:active={gran === option}
          aria-pressed={gran === option}
          onclick={() => onGran(option as "day" | "month" | "year")}
        >
          {option}
        </button>
      {/each}
      {#if seriesAvailable}
        <span class="period-count">{chrono.length} periods</span>
      {:else}
        <span class="period-count">Period series unavailable</span>
      {/if}
    </div>
  {/if}

  {#if section === "all" || section === "rings"}
    {#if ringData.length}
      <RuledSection label="Move, exercise, stand.">
        {#if latestRingDay}<p class="as-of">{latestRingDay.day}</p>{/if}
        <DailyRings rings={ringData} />
      </RuledSection>
    {:else}
      <RuledSection label="Move, exercise, stand.">
        <EmptyNote text={ringsHeroEmptyNote()} />
      </RuledSection>
    {/if}
  {/if}

  {#if section === "all" || section === "series"}
    <RuledSection label="Pattern summary">
      {#if summary.empty}
        <EmptyNote text={summary.empty} />
      {:else}
        <StatRow
          ariaLabel="Pattern summary"
          figures={summary.figures}
          columns={summary.figures.length}
        />
      {/if}
    </RuledSection>

    <RuledSection label="Steps over time">
      {#if !shortSeries}
        <BarChart
          categories={chrono.map((item) => axisLabel(item.label, gran))}
          primary={{
            name: "Steps",
            values: chrono.map((item) => item.steps),
            formatter: (value) => value.toLocaleString(),
          }}
          secondary={{
            name: "Move closure",
            values: chrono.map((item) => item.moveClosedPct),
            formatter: (value) => `${value}%`,
          }}
          onBarClick={drillable ? onDrillIndex : undefined}
        />
        {#if drillable}
          <p class="note">Use a bar or the period table to zoom in.</p>
        {/if}
      {:else}
        <EmptyNote text={shortSeriesSummary(chrono)} />
        {#if drillable && chrono.length > 0}
          <p class="note">Use the period table below to zoom in.</p>
        {/if}
      {/if}
    </RuledSection>

    <RuledSection label="Compare signals">
      <p class="note">— means no source value</p>
      {#if chrono.length === 0}
        <EmptyNote text="No periods recorded in this scope." />
      {:else}
        <MetricTable
          ariaLabel="Compare signals"
          scrollLabel="Compare signals"
          minWidth="38rem"
          nowrap
          numericAlign
          dense
        >
          <thead>
            <tr>
              <th>Period</th>
              <th>Steps</th>
              <th>Distance</th>
              <th>Resting HR</th>
              <th>HRV</th>
              <th>Move</th>
            </tr>
          </thead>
          <tbody>
            {#each [...chrono].reverse() as item}
              <tr>
                <td>
                  {#if drillable}
                    <PeriodDrill
                      label={item.label}
                      period={item.period}
                      value={item.steps}
                      onDrill={onDrillPeriod}
                    />
                  {:else}
                    {item.label}
                  {/if}
                </td>
                <td>{figureValue(item.steps)}</td>
                <td>{figureValue(item.distance, 1)}</td>
                <td>{figureValue(item.resting_hr, 1)}</td>
                <td>{figureValue(item.hrv_sdnn, 1)}</td>
                <td>
                  {item.moveClosedPct == null
                    ? "—"
                    : `${Math.round(item.moveClosedPct)}%`}
                </td>
              </tr>
            {/each}
          </tbody>
        </MetricTable>
      {/if}
    </RuledSection>
  {/if}
</section>

<style>
  .almanac-daily {
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }
  .standfirst {
    margin: calc(var(--space-1) * -1) 0 var(--space-2);
    text-align: center;
    font-style: italic;
    font-size: var(--type-label);
    color: var(--almanac-ink-muted);
  }

  /* The aggregation band: a small-caps key, then the three scales as text
     buttons with the accent underline on the active one — the ruled row the
     prototype's tabs draw. */
  .controls {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin-block-start: var(--space-3);
    padding-block-end: var(--space-2);
    border-block-end: 1px solid var(--almanac-rule-soft);
  }
  .controls-label {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .controls button {
    position: relative;
    min-height: var(--control-target-min);
    padding: 0.15rem 0;
    border: 0;
    background: none;
    color: var(--almanac-ink-muted);
    font: inherit;
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .controls button.active {
    color: var(--almanac-accent);
    font-weight: 700;
  }
  .controls button.active::after {
    content: "";
    position: absolute;
    inset: auto 0 -0.05rem;
    border-block-end: 3px solid var(--almanac-accent);
  }
  .controls button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .period-count {
    margin-inline-start: auto;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .as-of {
    margin: 0 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
  }

  .note {
    margin: var(--space-1) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
</style>
