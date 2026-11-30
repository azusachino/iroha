<script lang="ts">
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
    ringGoalSourceDate,
    theme,
    children,
  }: DailyThemeProps = $props();

  const drillable = $derived(gran !== "day");
  const latest = $derived(chrono.at(-1));
  const useShortSeriesSummary = $derived(
    chrono.length < SERIES_CHART_MIN_POINTS,
  );

  function display(value: number | null | undefined, digits = 0): string {
    if (value == null || !Number.isFinite(value)) return "—";
    return value.toLocaleString(undefined, {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    });
  }

  function axisLabel(label: string): string {
    if (gran !== "day") return label;
    const date = new Date(`${label}T00:00:00Z`);
    return `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
  }

  const primaryMetric = $derived<FocalPrimaryMetric>({
    label: gran === "day" ? "Latest day steps" : "Latest period steps",
    value: latest?.steps == null ? "—" : display(latest.steps),
    unit:
      latest?.steps == null ? undefined : gran === "day" ? "steps" : "steps/d",
    detail: latest ? latest.label : undefined,
  });

  const secondaryItems = $derived.by<FocalSecondaryItem[]>(() => {
    if (!latest) return [];
    const items: FocalSecondaryItem[] = [];

    if (latest.distance != null) {
      items.push({
        label: "Distance",
        value: `${display(latest.distance, 1)} km`,
        detail: latest.label,
      });
    }

    if (latest.moveClosedPct != null) {
      items.push({
        label: "Move closure",
        value: `${Math.round(latest.moveClosedPct)}%`,
        detail: latest.label,
      });
    }

    if (latest.resting_hr != null) {
      items.push({
        label: "Resting HR",
        value: `${display(latest.resting_hr, 1)} bpm`,
        detail: latest.label,
      });
    } else if (latest.hrv_sdnn != null) {
      items.push({
        label: "HRV (SDNN)",
        value: `${display(latest.hrv_sdnn, 1)} ms`,
        detail: latest.label,
      });
    }

    return items;
  });

  const focalEmptyNote = $derived.by(() => {
    if (chrono.length === 0)
      return "No pattern periods recorded in this scope.";
    if (latest?.steps == null)
      return "Steps unavailable for the latest period.";
    return undefined;
  });

  const shortSeriesSummary = $derived.by(() => {
    if (chrono.length === 0) {
      return "No periods recorded in this scope.";
    }
    if (chrono.length === 1) {
      const only = chrono[0];
      const stepsText =
        only.steps == null
          ? "steps unavailable"
          : `${display(only.steps)} steps`;
      return `Single period recorded: ${only.label} · ${stepsText}.`;
    }
    const [first, second] = chrono;
    const firstSteps =
      first.steps == null
        ? "steps unavailable"
        : `${display(first.steps)} steps`;
    const secondSteps =
      second.steps == null
        ? "steps unavailable"
        : `${display(second.steps)} steps`;
    return `Two periods recorded: ${first.label} (${firstSteps}) and ${second.label} (${secondSteps}).`;
  });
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
        {#if ringGoalSourceDate}
          <p class="goal-note">
            Missing goals last recorded {ringGoalSourceDate}
          </p>
        {/if}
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
          categories={chrono.map((item) => axisLabel(item.label))}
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
          <p class="drill-hint">Use a bar or the period table to zoom in.</p>
        {/if}
      {:else}
        <EmptyNote text={shortSeriesSummary} />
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
                <td>{display(item.steps)}</td>
                <td>{display(item.distance, 1)}</td>
                <td>{display(item.resting_hr, 1)}</td>
                <td>{display(item.hrv_sdnn, 1)}</td>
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
  .goal-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .drill-hint {
    margin: 0.25rem 0 0;
    color: var(--text-muted);
    font-size: 0.72rem;
    font-style: italic;
  }
</style>
