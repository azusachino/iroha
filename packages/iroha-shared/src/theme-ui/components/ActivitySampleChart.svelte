<script lang="ts">
  import { onMount } from "svelte";
  import { useTheme } from "../context.svelte";
  import { attachChartInstance } from "../../theme/chart-presentation";
  import { chartSignature } from "./chart-signature";
  import { LineChart } from "echarts/charts";
  import { GridComponent, TooltipComponent } from "echarts/components";
  import { init, use } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import type { ECharts } from "echarts/core";

  use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

  let {
    xValues,
    xLabel,
    values,
    title,
    axisLabel,
    unit = "",
    caption = "",
  }: {
    xValues: number[];
    xLabel: string;
    values: (number | null)[];
    // The panel heading, e.g. "Running power across the record".
    title: string;
    // The y-axis and table-column name, e.g. "Power".
    axisLabel: string;
    // Value suffix in tooltips and the table, e.g. "W".
    unit?: string;
    // Where the series came from; a sample panel always says so.
    caption?: string;
  } = $props();

  const theme = useTheme();
  // Several sample panels can sit on one page; the labelled-by id must be
  // unique per panel, so it comes from the panel's own title.
  const titleId = $derived(
    `activity-sample-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  );
  // The unit names itself everywhere the series does, so axis, tooltip and
  // table column cannot disagree about what the numbers mean.
  const labeledAxis = $derived(unit ? `${axisLabel} (${unit})` : axisLabel);

  let container: HTMLDivElement;
  let chart: ECharts | undefined;

  function seriesColor(styles: CSSStyleDeclaration): string {
    // The owning composition sets --accent to the record's sport color; the
    // panel's one series reads as that record's own measurement line.
    return styles.getPropertyValue("--accent").trim() || "#4f8cff";
  }

  function formatValue(value: number | null): string {
    if (value == null) return "No observation";
    const rounded =
      Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
    return unit ? `${rounded} ${unit}` : rounded;
  }

  function formatXAxis(value: number | undefined) {
    return value == null ? "" : `${value.toFixed(value < 10 ? 1 : 0)} min`;
  }

  function render() {
    if (!chart) return;
    const styles = getComputedStyle(container);
    const text = styles.getPropertyValue("--text").trim();
    const muted = styles.getPropertyValue("--text-muted").trim() || "#9aa3b2";
    const border = styles.getPropertyValue("--border").trim() || "#2a2f3a";
    const surface = styles.getPropertyValue("--surface-2").trim();
    const gridColor = styles.getPropertyValue("--chart-grid").trim() || border;
    const color = seriesColor(styles);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    chart.setOption({
      animation: !reducedMotion,
      animationDuration: reducedMotion ? 0 : 500,
      grid: { top: 34, right: 52, bottom: 52, left: 48 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "line", lineStyle: { color: muted, width: 1 } },
        backgroundColor: surface,
        borderColor: border,
        textStyle: { color: text, fontSize: 11 },
        formatter: (params: Array<{ value: [number, number | null] }>) => {
          const x = params[0]?.value?.[0];
          const value = params[0]?.value?.[1] ?? null;
          return `${xLabel}: ${formatXAxis(x)}<br/>${labeledAxis}: <strong>${formatValue(value)}</strong>`;
        },
      },
      xAxis: {
        type: "value",
        min: "dataMin",
        max: "dataMax",
        axisLabel: {
          color: muted,
          fontSize: 10,
          formatter: (value: number) => formatXAxis(value),
        },
        axisLine: { lineStyle: { color: border } },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: "value",
        name: labeledAxis,
        axisLabel: { color, fontSize: 10 },
        axisLine: { lineStyle: { color } },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          name: labeledAxis,
          type: "line",
          showSymbol: false,
          smooth: 0.12,
          connectNulls: false,
          lineStyle: { color, width: 2 },
          itemStyle: { color },
          data: xValues.map((x, i) => [x, values[i] ?? null]),
        },
      ],
    });
  }

  onMount(() => {
    chart = init(container, undefined, { renderer: "canvas" });
    attachChartInstance(container, chart);
    render();
    const resize = new ResizeObserver(() => chart?.resize());
    resize.observe(container);
    return () => {
      resize.disconnect();
      attachChartInstance(container, undefined);
      chart?.dispose();
    };
  });

  let lastSignature: string | undefined;
  $effect(() => {
    const next = chartSignature(xValues, xLabel, values, axisLabel, unit);
    if (next === lastSignature) return;
    lastSignature = next;
    render();
  });
</script>

<section
  class="activity-sample-chart"
  data-theme={theme.definition().identity.id}
  aria-labelledby={titleId}
>
  <header>
    <div>
      <p class="chart-kicker">Recorded measurements</p>
      <h2 id={titleId}>{title}</h2>
    </div>
    <span>{xLabel}</span>
  </header>
  <div
    class="chart"
    bind:this={container}
    role="img"
    aria-label="{title}. Exact measurements are available in the sample data table."
  ></div>
  {#if caption}<p class="chart-caption">{caption}</p>{/if}
  <details class="chart-data">
    <summary>View {axisLabel.toLowerCase()} data</summary>
    <div class="table-wrap">
      <table>
        <caption>Recorded {axisLabel.toLowerCase()} measurements</caption>
        <thead>
          <tr>
            <th scope="col">{xLabel}</th>
            <th scope="col">{labeledAxis}</th>
          </tr>
        </thead>
        <tbody>
          {#each xValues as x, index}
            <tr>
              <th scope="row">{formatXAxis(x)}</th>
              <td>{formatValue(values[index] ?? null)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
</section>

<style>
  .activity-sample-chart {
    display: grid;
    /* Explicit zero-minimum track: the ECharts canvas inside holds an inline
       pixel width, and an implicit auto track sizes to its min-content, so
       the chart would overflow a phone viewport instead of shrinking. */
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.75rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .activity-sample-chart > header {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
  }

  .activity-sample-chart h2,
  .activity-sample-chart p {
    margin: 0;
  }

  .chart-kicker {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .activity-sample-chart h2 {
    margin-top: 0.3rem;
    font-size: 1.25rem;
  }

  .activity-sample-chart > header > span {
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .chart-caption {
    color: var(--text-muted);
    font-size: 0.76rem;
  }

  .activity-sample-chart[data-theme="grapher"] {
    border-radius: 2px;
    border-bottom-width: 3px;
  }

  @media (max-width: 640px) {
    .activity-sample-chart > header {
      align-items: flex-start;
      flex-direction: column;
    }
  }

  .chart {
    width: 100%;
    height: 260px;
    min-height: 200px;
  }

  /* ECharts writes the canvas width as an inline pixel style at init time;
     cap it so a stale width (a viewport resize before the next render)
     cannot hold a grid track or the document open. */
  .chart :global(canvas) {
    max-width: 100%;
  }

  .chart-data {
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .chart-data summary {
    width: fit-content;
    cursor: pointer;
  }

  .table-wrap {
    margin-top: 0.5rem;
    overflow-x: auto;
  }

  table {
    width: 100%;
    min-width: 16rem;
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
</style>
