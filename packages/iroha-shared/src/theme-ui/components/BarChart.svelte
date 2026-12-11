<script lang="ts">
  // Generic themed ECharts bar chart for the per-theme Daily/Sleep pattern
  // views. Those were previously hand-rolled div/SVG bars with no chart
  // library backing -- no hover, no tooltip, and (on the Sleep page) an
  // x-axis that truncated every label to an identical, unreadable prefix.
  // This gives every theme the same real interactivity; per-theme color and
  // orientation keep some of each theme's own identity.
  import { onMount } from "svelte";
  import { chartSignature } from "./chart-signature";
  import { resolveColor } from "./chart-color";
  import { BarChart as EchartsBarChart, LineChart } from "echarts/charts";
  import {
    GridComponent,
    LegendComponent,
    TooltipComponent,
  } from "echarts/components";
  import { init, use } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import type { ECharts } from "echarts/core";
  import { categoryColor } from "../../domain/category-color";
  import { axisRange, formatAxisTick } from "../../format/axis";
  import { chartFontSize } from "../../theme/chart-typography";
  import {
    attachChartInstance,
    observeChartPresentation,
  } from "../../theme/chart-presentation";

  use([
    EchartsBarChart,
    LineChart,
    GridComponent,
    LegendComponent,
    TooltipComponent,
    CanvasRenderer,
  ]);

  export interface BarSeries {
    name: string;
    values: (number | null)[];
    color?: string;
    colors?: (string | undefined)[];
    formatter?: (value: number) => string;
    axis?: { unit: string; scale?: number; minimumInterval?: number };
  }

  let {
    categories,
    primary,
    secondary,
    orientation = "vertical",
    primaryType = "bar",
    categorical = false,
    activeIndex = null,
    onBarClick,
    height = 260,
    showDataTable = true,
    categoryLabel = "Category",
  }: {
    categories: string[];
    /** The first column's name, when "Category" is not what the rows hold. */
    categoryLabel?: string;
    primary: BarSeries;
    secondary?: BarSeries;
    orientation?: "vertical" | "horizontal";
    primaryType?: "bar" | "line";
    categorical?: boolean;
    activeIndex?: number | null;
    onBarClick?: (index: number) => void;
    height?: number;
    showDataTable?: boolean;
  } = $props();

  let container: HTMLDivElement;
  let chart: ECharts | undefined;

  function defaultFormatter(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  function formatTableValue(series: BarSeries, index: number): string {
    const value = series.values[index];
    if (value == null || !Number.isFinite(value)) return "No observation";
    return (series.formatter || defaultFormatter)(value);
  }

  function render() {
    if (!chart) return;
    const styles = getComputedStyle(container);
    const text = styles.getPropertyValue("--text").trim();
    const fontSize = chartFontSize(styles);
    const muted = styles.getPropertyValue("--text-muted").trim() || "#9aa3b2";
    const border = styles.getPropertyValue("--border").trim() || "#2a2f3a";
    const accent = styles.getPropertyValue("--accent").trim() || "#5c8dff";
    const gridColor = styles.getPropertyValue("--chart-grid").trim() || border;
    const primaryColor = resolveColor(primary.color, styles, accent);
    const barPalette = ["--sport-run", "--sport-walk", "--sport-ride", "--sport-swim", "--mark-violet", "--mark-amber"].map(
      (token) => styles.getPropertyValue(token).trim() || accent,
    );
    const primaryFormat = primary.formatter || defaultFormatter;
    const secondaryFormat = secondary?.formatter || defaultFormatter;
    const categoryAxis = {
      type: "category" as const,
      data: categories,
      axisLabel: { color: muted, fontSize },
      axisLine: { lineStyle: { color: border } },
      axisTick: { show: false },
    };
    const range = axisRange(primary.values, primary.axis?.minimumInterval);
    const valueAxis = {
      type: "value" as const,
      ...(primary.axis ? { ...range, name: primary.axis.unit, nameTextStyle: { color: muted } } : {}),
      axisLabel: {
        color: muted,
        fontSize,
        hideOverlap: true,
        formatter: (value: number) => primary.axis
          ? formatAxisTick(value, range.interval, primary.axis.scale)
          : primaryFormat(value),
      },
      axisLine: { lineStyle: { color: border } },
      splitLine: { lineStyle: { color: gridColor } },
    };

    chart.clear();
    chart.setOption({
      animation: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      animationDuration: window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches
        ? 0
        : 500,
      animationEasing: "cubicOut",
      grid:
        orientation === "horizontal"
          ? // right must fit the widest formatted value label drawn past the
            // bar end (e.g. a JPY total like "¥244,053") -- 24px only fit
            // 2-3 characters and clipped every value with a thousands group.
            { top: 12, right: 64, bottom: 32, left: 90 }
          : { top: primary.axis ? 32 : 12, right: secondary ? 44 : 16, bottom: 32, left: 48 },
      legend: {
        show: !!secondary,
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 3,
        textStyle: { color: muted, fontSize },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: styles.getPropertyValue("--surface-2").trim(),
        borderColor: border,
        textStyle: { color: text, fontSize },
        formatter: (
          params: Array<{
            axisValue: string;
            seriesName: string;
            value: number | null;
            color: string;
          }>,
        ) => {
          const rows = params.map((item) => {
            const fmt =
              item.seriesName === primary.name
                ? primaryFormat
                : secondaryFormat;
            const value =
              item.value == null ? "No observation" : fmt(item.value);
            return `<span style="color:${item.color}">●</span> ${item.seriesName}: <strong>${value}</strong>`;
          });
          return `${params[0]?.axisValue}<br/>${rows.join("<br/>")}`;
        },
      },
      // ECharts' generated description turns null gaps into the literal
      // string "NaN". The surrounding component supplies a stable image
      // label, and chart/table views expose the exact values without
      // manufacturing observations for missing periods.
      aria: { enabled: false },
      xAxis: orientation === "horizontal" ? valueAxis : categoryAxis,
      yAxis: orientation === "horizontal" ? categoryAxis : valueAxis,
      series: [
        {
          name: primary.name,
          type: primaryType,
          data: primary.values.map((value, index) => ({
            value: value != null && Number.isFinite(value) ? value : null,
            itemStyle: {
              color: primary.colors?.[index]
                ? resolveColor(primary.colors[index], styles, primaryColor)
                : categorical
                  ? resolveColor(
                      categoryColor(categories[index]),
                      styles,
                      muted,
                    )
                  : primaryType === "bar"
                    ? barPalette[index % barPalette.length]
                    : primaryColor,
              opacity: activeIndex == null || activeIndex === index ? 1 : 0.45,
            },
          })),
          barMaxWidth: 28,
          smooth: primaryType === "line" ? 0.25 : undefined,
          showSymbol: primaryType === "line",
          symbolSize: primaryType === "line" ? 7 : undefined,
          lineStyle:
            primaryType === "line"
              ? { color: primaryColor, width: 3 }
              : undefined,
          areaStyle:
            primaryType === "line"
              ? { color: primaryColor, opacity: 0.12 }
              : undefined,
          label:
            orientation === "horizontal" && primaryType === "bar"
              ? {
                  show: true,
                  position: "right" as const,
                  color: text,
                  fontSize,
                  formatter: (params: { value: number | null }) =>
                    params.value == null ? "—" : primaryFormat(params.value),
                }
              : undefined,
          itemStyle: {
            color: primaryColor,
            borderRadius:
              primaryType === "bar"
                ? orientation === "horizontal"
                  ? [0, 7, 7, 0]
                  : [7, 7, 0, 0]
                : undefined,
          },
          emphasis: { itemStyle: { color: primaryColor } },
        },
        ...(secondary
          ? [
              {
                name: secondary.name,
                type: "line" as const,
                data: secondary.values,
                showSymbol: false,
                lineStyle: {
                  color: resolveColor(secondary.color, styles, muted),
                  width: 2,
                  type: "dashed" as const,
                },
                itemStyle: { color: resolveColor(secondary.color, styles, muted) },
              },
            ]
          : []),
      ],
    });
  }

  onMount(() => {
    chart = init(container, undefined, { renderer: "canvas" });
    attachChartInstance(container, chart);
    render();
    if (onBarClick) {
      chart.on(
        "click",
        (params: { componentType: string; dataIndex: number }) => {
          if (params.componentType === "series") onBarClick(params.dataIndex);
        },
      );
    }
    const resize = new ResizeObserver(() => chart?.resize());
    resize.observe(container);
    const stopPresentation = observeChartPresentation(render);
    return () => {
      stopPresentation();
      resize.disconnect();
      attachChartInstance(container, undefined);
      chart?.dispose();
    };
  });

  let lastSignature: string | undefined;
  $effect(() => {
    const next = chartSignature(
      categories,
      primary,
      secondary,
      orientation,
      primaryType,
      categorical,
      activeIndex,
    );
    if (next === lastSignature) return;
    lastSignature = next;
    render();
  });
</script>

<div
  class="bar-chart"
  style={`--h:${height}px`}
  bind:this={container}
  role="img"
  aria-label={`${primary.name} chart. Exact values are available in the chart data table.`}
></div>
{#if showDataTable}
  <details class="chart-data">
    <summary>View chart data</summary>
    <div class="table-wrap">
      <table>
        <caption>{primary.name} by {categoryLabel.toLowerCase()}</caption>
        <thead>
          <tr>
            <th scope="col">{categoryLabel}</th>
            <th scope="col">{primary.name}</th>
            {#if secondary}<th scope="col">{secondary.name}</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each categories as category, index}
            <tr>
              <th scope="row">{category}</th>
              <td>{formatTableValue(primary, index)}</td>
              {#if secondary}<td>{formatTableValue(secondary, index)}</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
{/if}

<style>
  .bar-chart {
    width: 100%;
    height: var(--h);
  }

  .chart-data {
    margin-top: 0.5rem;
    color: var(--text-muted);
    font-size: var(--type-label);
  }

  .chart-data summary {
    width: fit-content;
    cursor: pointer;
  }

  /* A size container, so the table can trade its comfortable minimum width
     for wrapping exactly when the wrap is too narrow to hold it. Without
     this, a phone-width card clips the value column behind a scroll the
     reader has no reason to suspect exists. */
  .table-wrap {
    margin-top: 0.5rem;
    overflow-x: auto;
    container-type: inline-size;
  }

  table {
    width: 100%;
    min-width: 24rem;
    border-collapse: collapse;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--border);
    text-align: right;
  }

  th:first-child,
  td:first-child {
    text-align: left;
  }

  thead th {
    color: var(--text-muted);
    font-weight: 650;
  }

  @container (max-width: 24rem) {
    table {
      min-width: 0;
    }
  }
</style>
