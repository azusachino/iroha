<script lang="ts">
  import { DISPLAY_LOCALE } from "../../format/locale";
  import type { DailyThemeProps } from "../../view-contracts/daily-view";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand, {
    type FocalPrimaryMetric,
    type FocalSecondaryItem,
  } from "../../components/FocalBand.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import RouteHeader from "../../components/RouteHeader.svelte";
  import RingGauge from "../components/RingGauge.svelte";
  import BarChart from "../components/BarChart.svelte";
  import PeriodDrill from "../components/PeriodDrill.svelte";
  import {
    axisLabel,
    dailyStepsLabel,
    figureValue,
    ringsHeroEmptyNote,
    shortSeriesSummary,
    summaryFigures,
  } from "../components/daily-view-helpers";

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
  const latest = $derived(chrono.at(-1));
  const useShortSeriesSummary = $derived(
    chrono.length < SERIES_CHART_MIN_POINTS,
  );

  // The focal band and the short-series note state the shared summary
  // derivation verbatim — Grapher adds no wording of its own, only the
  // FocalBand mapping — so either language can change the words in one
  // place.
  const summary = $derived(summaryFigures(chrono, gran));

  const primaryMetric = $derived.by<FocalPrimaryMetric>(() => {
    const steps = summary.figures.find((figure) => figure.key === "steps");
    return {
      label: steps?.label ?? dailyStepsLabel(gran),
      value: steps?.value ?? "—",
      unit: latest?.steps == null ? undefined : steps?.unit,
      detail: latest?.label,
    };
  });

  const secondaryItems = $derived<FocalSecondaryItem[]>(
    summary.figures
      .filter((figure) => figure.key !== "steps")
      .map((figure) => ({
        label: figure.label,
        value: figure.value,
        detail: figure.sub,
      })),
  );

  const focalEmptyNote = $derived(summary.empty);

  const shortSeriesText = $derived(shortSeriesSummary(chrono));
</script>

<section
  class="grapher-daily"
  data-theme={theme}
  aria-label={section === "controls"
    ? "Pattern controls"
    : section === "rings"
      ? "Latest pattern rings"
      : section === "series"
        ? "Pattern evidence"
        : "Daily patterns"}
>
  {#if section === "all" || section === "controls"}
    <RouteHeader
      title="How does the pattern move?"
      context="Choose a time scale, compare the signals, and inspect the underlying periods."
    />

    {@render children?.()}

    <div class="controls">
      <span class="kicker">Aggregation</span>
      {#each ["day", "month", "year"] as option}
        <button
          class:active={gran === option}
          aria-pressed={gran === option}
          onclick={() => onGran(option as "day" | "month" | "year")}
        >
          {option}
        </button>
      {/each}
      {#if seriesAvailable}<span class="period-count">
          {chrono.length} periods
        </span>{:else}<span class="period-count">
          Period series unavailable
        </span>{/if}
    </div>
  {/if}

  {#if section === "all" || section === "rings"}
    {#if ringData.length}
      <PanelFrame title="Move, exercise, stand.">
        {#snippet meta()}
          {#if latestRingDay}<strong>{latestRingDay.day}</strong>{/if}
        {/snippet}
        <RingGauge rings={ringData} />
      </PanelFrame>
    {:else}
      <PanelFrame title="Move, exercise, stand.">
        <EmptyNote text={ringsHeroEmptyNote()} />
      </PanelFrame>
    {/if}
  {/if}

  {#if section === "all" || section === "series"}
    <FocalBand
      heading="Pattern summary"
      primary={primaryMetric}
      secondary={secondaryItems}
      empty={focalEmptyNote}
    />

    <PanelFrame title="Steps over time">
      {#snippet meta()}
        {#if latest}<strong>{latest.label}</strong>{/if}
      {/snippet}
      {#if !useShortSeriesSummary}
        <BarChart
          categories={chrono.map((item) => axisLabel(item.label, gran))}
          primary={{
            name: "Steps",
            values: chrono.map((item) => item.steps),
            formatter: (value) => value.toLocaleString(DISPLAY_LOCALE),
          }}
          secondary={{
            name: "Move closure",
            values: chrono.map((item) => item.moveClosedPct),
            formatter: (value) => `${value}%`,
          }}
          onBarClick={drillable ? onDrillIndex : undefined}
        />
        {#if drillable}
          <p class="drill-hint">Use a bar or the period table to zoom in.</p>
        {/if}
      {:else}
        <EmptyNote text={shortSeriesText} />
        {#if drillable && chrono.length > 0}
          <p class="drill-hint">Use the period table below to zoom in.</p>
        {/if}
      {/if}
    </PanelFrame>

    <PanelFrame title="Compare signals">
      {#snippet meta()}
        <span>— means no source value</span>
      {/snippet}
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
    </PanelFrame>
  {/if}
</section>

<style>
  .grapher-daily {
    display: grid;
    gap: 1rem;
    min-width: 0;
  }
  .grapher-daily > * {
    min-width: 0;
  }
  .kicker {
    margin: 0;
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    padding: 0.75rem 0;
    border-bottom: 1px solid var(--border);
  }
  .controls .kicker {
    margin: 0 0.6rem 0 0;
  }
  .controls button {
    min-height: var(--control-target-min, 24px);
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text-muted);
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
    transition:
      background-color var(--motion-micro),
      border-color var(--motion-micro),
      color var(--motion-micro),
      transform var(--motion-micro);
  }
  .controls button.active,
  .controls button:hover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    color: var(--text);
  }
  .controls button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .controls button:active {
    transform: scale(0.96);
  }
  .period-count {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .drill-hint {
    margin: 0.25rem 0 0;
    color: var(--text-muted);
    font-size: 0.72rem;
    font-style: italic;
  }
</style>
