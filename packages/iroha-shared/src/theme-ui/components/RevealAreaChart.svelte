<script lang="ts">
  // The showcase's time-series chart: a smooth accent line over a soft area
  // fill on ruled axes, whose series draws in progressively the first time
  // the chart scrolls into view (an IntersectionObserver hands the reveal to
  // ECharts' own line animation). It is the animated, non-bar alternative
  // the Almanac showcase renders instead of BarChart; Grapher's compositions
  // keep BarChart untouched. The reveal mechanics and the option builder
  // live in reveal-charts.ts; the exact values stay in the accessible data
  // table below, which a reader without hover or motion can always open.
  import { onMount } from "svelte";
  import { LineChart } from "echarts/charts";
  import { GridComponent, TooltipComponent } from "echarts/components";
  import { init, use } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import type { ECharts } from "echarts/core";
  import {
    attachChartInstance,
    observeChartPresentation,
  } from "../../theme/chart-presentation";
  import { chartSignature } from "./chart-signature";
  import BarChartDataTable from "./BarChartDataTable.svelte";
  import { buildTrendOption } from "./reveal-chart-options";
  import {
    formatSeriesValue,
    observeReveal,
    prefersReducedMotion,
    readChartInk,
    readFontToken,
    readSurface,
    startsInView,
    type TrendSeries,
  } from "./reveal-charts";

  use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

  let {
    categories,
    series,
    categoryLabel = "Category",
    activeIndex = null,
    height = 220,
    showDataTable = true,
    ariaLabel = null,
    labelFontToken = undefined,
  }: {
    categories: string[];
    series: TrendSeries;
    /** The first table column's name, when "Category" is not what the rows hold. */
    categoryLabel?: string;
    /** The selected category, dimming the others (the reading trend's year). */
    activeIndex?: number | null;
    height?: number;
    showDataTable?: boolean;
    /** Overrides the default "<name> chart. Exact values are …" label. */
    ariaLabel?: string | null;
    /** A custom-property token naming the label font (Almanac's serif). */
    labelFontToken?: string | undefined;
  } = $props();

  let container: HTMLDivElement;
  let chart: ECharts | undefined;
  // The one-shot reveal: false means "below the fold, drawn at rest"; a
  // reduced-motion reader never reveals, so the final state paints at once.
  let revealed = false;

  function render() {
    if (!chart) return;
    const styles = getComputedStyle(container);
    chart.clear();
    chart.setOption(
      buildTrendOption({
        categories,
        series,
        activeIndex,
        animate: !prefersReducedMotion() && revealed,
        ink: readChartInk(styles),
        surface: readSurface(styles),
        fontFamily: readFontToken(styles, labelFontToken),
      }),
    );
  }

  onMount(() => {
    chart = init(container, undefined, { renderer: "canvas" });
    attachChartInstance(container, chart);
    // An above-fold chart reveals before its first paint, so its draw-in is
    // the first thing a reader sees and no finished frame flashes first.
    if (startsInView(container) && !prefersReducedMotion()) revealed = true;
    render();
    const stopReveal = observeReveal(container, () => {
      if (revealed || prefersReducedMotion()) return;
      revealed = true;
      render();
    });
    const resize = new ResizeObserver(() => chart?.resize());
    resize.observe(container);
    const stopPresentation = observeChartPresentation(render);
    return () => {
      stopReveal();
      stopPresentation();
      resize.disconnect();
      attachChartInstance(container, undefined);
      chart?.dispose();
    };
  });

  let lastSignature: string | undefined;
  $effect(() => {
    const next = chartSignature(categories, series, activeIndex);
    if (next === lastSignature) return;
    lastSignature = next;
    render();
  });
</script>

<div
  class="area-chart"
  style={`--h:${height}px`}
  bind:this={container}
  role="img"
  data-chart-kind="area"
  aria-label={ariaLabel ??
    `${series.name} chart. Exact values are available in the chart data table.`}
></div>
{#if showDataTable}
  <BarChartDataTable
    caption={`${series.name} by ${categoryLabel.toLowerCase()}`}
    columns={[categoryLabel, series.name]}
    rows={categories.map((category, index) => ({
      label: category,
      cells: [formatSeriesValue(series, index)],
    }))}
  />
{/if}

<style>
  .area-chart {
    width: 100%;
    height: var(--h);
  }

  /* ECharts writes the canvas width as an inline pixel style at init time;
     cap it so a stale width cannot hold a grid track open. */
  .area-chart :global(canvas) {
    max-width: 100%;
  }
</style>
