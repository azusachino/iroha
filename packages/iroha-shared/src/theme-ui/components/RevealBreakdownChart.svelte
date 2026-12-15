<script lang="ts">
  // The showcase's category-breakdown chart, the non-bar form: a proportional
  // ring for parts of a whole with at most six categories, a ranked dot row
  // otherwise or whenever the caller says the categories are ordinal (a ring
  // would read a scale's order as segments of a whole). Both forms animate in
  // on the chart's first reveal, the same IntersectionObserver hand-off the
  // area chart uses, and both read exactly: hover/focus tooltips and the
  // accessible data table carry the exact values. The Almanac compositions
  // render this instead of BarChart's bars; Grapher keeps BarChart. The
  // geometry choice and the option builders live in reveal-charts.ts.
  import { onMount } from "svelte";
  import { LineChart, PieChart } from "echarts/charts";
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
  import {
    buildDotRowOption,
    buildRingOption,
  } from "./reveal-chart-options";
  import {
    formatSeriesValue,
    observeReveal,
    prefersReducedMotion,
    readChartInk,
    readFontToken,
    readSurface,
    resolveBreakdownForm,
    resolveNominalPalette,
    startsInView,
    type BreakdownSeries,
  } from "./reveal-charts";

  use([LineChart, PieChart, GridComponent, TooltipComponent, CanvasRenderer]);

  let {
    categories,
    series,
    categoryLabel = "Category",
    form = "auto",
    categorical = false,
    height = undefined,
    showDataTable = true,
    ariaLabel = null,
    labelFontToken = undefined,
  }: {
    categories: string[];
    series: BreakdownSeries;
    /** The first table column's name, when "Category" is not what the rows hold. */
    categoryLabel?: string;
    /** "auto" picks ring ≤6 categories, dot row past that; a caller pins
     * "dot" for an ordinal scale the ring would read as a whole. */
    form?: "auto" | "ring" | "dot";
    /** Nominal categories take the nominal palette; ordinal ones stay in the
     * one accent, so order never reads as category. */
    categorical?: boolean;
    height?: number | undefined;
    showDataTable?: boolean;
    ariaLabel?: string | null;
    labelFontToken?: string | undefined;
  } = $props();

  let container: HTMLDivElement;
  let chart: ECharts | undefined;
  let revealed = false;

  const resolvedForm = $derived(resolveBreakdownForm(form, categories.length));
  // The ring is square; dot rows grow a row per category like the ruled
  // lists around them.
  const chartHeight = $derived(
    height ?? (resolvedForm === "ring" ? 220 : Math.max(160, 44 + categories.length * 26)),
  );

  function render() {
    if (!chart) return;
    const styles = getComputedStyle(container);
    const ink = readChartInk(styles);
    const animate = !prefersReducedMotion() && revealed;
    const palette = categorical
      ? resolveNominalPalette(styles, ink.accent)
      : [ink.accent];
    chart.clear();
    chart.setOption(
      resolvedForm === "ring"
        ? buildRingOption({
            categories,
            series,
            sliceColors: palette,
            animate,
            ink,
            surface: readSurface(styles),
            paper:
              styles.getPropertyValue("--almanac-paper").trim() ||
              styles.getPropertyValue("--surface").trim() ||
              ink.border,
            fontFamily: readFontToken(styles, labelFontToken),
          })
        : buildDotRowOption({
            categories,
            series,
            pointColors: palette,
            animate,
            ink,
            surface: readSurface(styles),
            fontFamily: readFontToken(styles, labelFontToken),
          }),
    );
  }

  onMount(() => {
    chart = init(container, undefined, { renderer: "canvas" });
    attachChartInstance(container, chart);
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
    const next = chartSignature(categories, series, resolvedForm, categorical);
    if (next === lastSignature) return;
    lastSignature = next;
    render();
  });
</script>

<div
  class="breakdown-chart"
  class:ring={resolvedForm === "ring"}
  style={`--h:${chartHeight}px`}
  bind:this={container}
  role="img"
  data-chart-kind={resolvedForm === "ring" ? "ring" : "dot"}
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
  .breakdown-chart {
    width: 100%;
    height: var(--h);
  }

  .breakdown-chart :global(canvas) {
    max-width: 100%;
  }
</style>
