<script lang="ts">
  import { onMount } from "svelte";
  import { BarChart } from "echarts/charts";
  import {
    GridComponent,
    LegendComponent,
    TooltipComponent,
  } from "echarts/components";
  import { init, use } from "echarts/core";
  import type { ECharts } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import { attachChartInstance } from "@iroha/shared/theme/chart-presentation";

  import { formatActivityPace, lapsTooltip } from "./activity-detail-series";
  import type { DisplayLap, HeartRateZone } from "./activity-detail-series";

  use([
    BarChart,
    CanvasRenderer,
    GridComponent,
    LegendComponent,
    TooltipComponent,
  ]);

  let {
    zones,
    measuredCount,
    laps,
    paceLabel,
    isSwimming,
    lapsAreDerived,
  }: {
    zones: HeartRateZone[];
    measuredCount: number;
    laps: DisplayLap[];
    paceLabel: string;
    isSwimming: boolean;
    lapsAreDerived: boolean;
  } = $props();

  let zoneChartContainer = $state<HTMLDivElement>();
  let lapsChartContainer = $state<HTMLDivElement>();
  let zoneChart: ECharts | null = null;
  let lapsChart: ECharts | null = null;

  function renderZoneChart() {
    if (!zoneChart || !zoneChartContainer || measuredCount === 0) return;
    const styles = getComputedStyle(zoneChartContainer);
    const border = styles.getPropertyValue("--border").trim() || "#2a2f3a";
    zoneChart.setOption({
      animation: false,
      grid: { left: 0, right: 0, top: 8, bottom: 8 },
      xAxis: { type: "value", max: measuredCount, show: false },
      yAxis: { type: "category", data: ["Heart rate"], show: false },
      tooltip: {
        trigger: "item",
        borderColor: border,
        formatter: (params: { seriesName: string; value: number }) =>
          `${params.seriesName}<br/>${params.value} samples (${Math.round((params.value / measuredCount) * 100)}%)`,
      },
      series: zones.map((zone) => ({
        name: zone.label,
        type: "bar",
        stack: "zones",
        barWidth: "58%",
        data: [zone.count],
        itemStyle: { color: zone.color },
      })),
    });
  }

  function renderLapsChart() {
    if (!lapsChart || !lapsChartContainer || laps.length === 0) return;
    const styles = getComputedStyle(lapsChartContainer);
    const border = styles.getPropertyValue("--border").trim() || "#2a2f3a";
    const muted = styles.getPropertyValue("--text-muted").trim() || "#68707a";
    const paceColor =
      styles.getPropertyValue("--chart-pace").trim() || "#10b981";
    const gridColor = styles.getPropertyValue("--chart-grid").trim() || border;
    lapsChart.setOption({
      animation: false,
      grid: { left: 62, right: 72, top: 12, bottom: 38 },
      xAxis: {
        type: "value",
        name: paceLabel,
        nameLocation: "middle",
        nameGap: 28,
        min: 0,
        axisLabel: {
          color: muted,
          formatter: (value: number) => formatActivityPace(value, isSwimming),
        },
        axisLine: { lineStyle: { color: border } },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: laps.map((lap) => `Split ${lap.lap_no}`),
        axisLabel: { color: muted },
        axisLine: { lineStyle: { color: border } },
      },
      tooltip: {
        trigger: "item",
        borderColor: border,
        formatter: (params: { dataIndex: number; value: number }) => {
          const lap = laps[params.dataIndex];
          return lapsTooltip(lap, formatActivityPace(params.value, isSwimming));
        },
      },
      series: [
        {
          name: "Pace",
          type: "bar",
          barWidth: "55%",
          itemStyle: { color: paceColor, borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: "right",
            color: paceColor,
            formatter: (params: { value: number }) =>
              formatActivityPace(params.value, isSwimming),
          },
          data: laps.map((lap) => lap.avg_pace_s_per_km),
        },
      ],
    });
  }

  onMount(() => {
    if (zoneChartContainer) {
      zoneChart = init(zoneChartContainer);
      attachChartInstance(zoneChartContainer, zoneChart);
    }
    if (lapsChartContainer) {
      lapsChart = init(lapsChartContainer);
      attachChartInstance(lapsChartContainer, lapsChart);
    }
    renderZoneChart();
    renderLapsChart();
    const resize = new ResizeObserver(() => {
      zoneChart?.resize();
      lapsChart?.resize();
    });
    if (zoneChartContainer) resize.observe(zoneChartContainer);
    if (lapsChartContainer) resize.observe(lapsChartContainer);
    return () => {
      resize.disconnect();
      if (zoneChartContainer)
        attachChartInstance(zoneChartContainer, undefined);
      if (lapsChartContainer)
        attachChartInstance(lapsChartContainer, undefined);
      zoneChart?.dispose();
      lapsChart?.dispose();
      zoneChart = null;
      lapsChart = null;
    };
  });

  $effect(() => {
    zones;
    measuredCount;
    laps;
    renderZoneChart();
    renderLapsChart();
  });
</script>

{#if zones.length}
  <section class="panel zone-panel">
    <div class="panel-heading">
      <div>
        <p class="kicker">Intensity</p>
        <h2>Heart-rate zones</h2>
      </div>
      <span>recorded distribution</span>
    </div>
    <div
      class="zone-chart"
      bind:this={zoneChartContainer}
      aria-label="Heart-rate zone distribution chart"
    ></div>
    <div class="zone-legend">
      {#each zones as zone}
        <span>
          <i style={`background: ${zone.color}`}></i>{zone.label}<b>
            {Math.round((zone.count / measuredCount) * 100)}%
          </b>
        </span>
      {/each}
    </div>
  </section>
{/if}

{#if laps.length}
  <section class="panel laps-panel">
    <div class="panel-heading">
      <div>
        <p class="kicker">Intervals</p>
        <h2>{isSwimming ? "100 m splits" : "1 km splits"}</h2>
      </div>
      <span>
        {laps.length} splits · {lapsAreDerived
          ? "derived from the route"
          : "from the activity record"}
      </span>
    </div>
    <div
      class="laps-chart"
      style={`height: ${Math.max(12, laps.length * 2.6 + 3)}rem`}
      bind:this={lapsChartContainer}
      aria-label="Split pace chart"
    ></div>
  </section>
{/if}

<style>
  .panel {
    display: grid;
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
  .panel-heading > span {
    color: var(--text-muted);
    font-size: 0.78rem;
  }
  .kicker {
    margin: 0 0 0.45rem;
    color: var(--accent);
    font-size: 0.66rem;
    font-weight: 750;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  h2 {
    margin: 0;
    font-family: Georgia, serif;
    font-weight: 400;
    letter-spacing: -0.05em;
    font-size: 1.15rem;
  }
  .zone-chart {
    width: 100%;
    height: 5.5rem;
  }
  .zone-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
    margin-top: 0.9rem;
    color: var(--text-muted);
    font-size: 0.76rem;
  }
  .zone-legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .zone-legend i {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
  }
  .zone-legend b {
    color: var(--text);
    font-weight: 600;
  }
  .laps-chart {
    width: 100%;
    min-height: 15rem;
    margin-bottom: 0;
  }
</style>
