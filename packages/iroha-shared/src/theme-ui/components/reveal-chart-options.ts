// The pure ECharts option builders behind the showcase's reveal charts
// (reveal-charts.ts owns the reveal mechanics): data and resolved theme ink
// in, plain option out — unit-tested without a DOM. The Almanac compositions
// never fork BarChart with the bars swapped; these builders draw the
// non-bar forms the owner chose for the showcase (issue #292): a smooth
// accent line over a soft area fill on ruled axes, a proportional ring in
// the nominal palette, and a ranked dot row whose connecting line is hidden.
import { axisRange, formatAxisTick } from "../../format/axis";
import {
  type BreakdownSeries,
  type ChartInk,
  defaultSeriesFormat,
  REVEAL_ANIMATION_MS,
  type TrendSeries,
} from "./reveal-charts";

const tooltipText = (ink: ChartInk, surface: string) => ({
  backgroundColor: surface,
  borderColor: ink.border,
  textStyle: { color: ink.text, fontSize: ink.fontSize },
});

const axisLineOf = (ink: ChartInk) => ({
  axisLine: { lineStyle: { color: ink.border } },
  axisTick: { show: false },
  axisLabel: { color: ink.muted, fontSize: ink.fontSize },
});

/** The reveal-gated line/area option: a smooth accent line over a soft area
 * fill on ruled axes. `animate` is the reveal's own decision — the drawn-in
 * series is ECharts' native line entry; with animation off the final state
 * paints at once, which is what a reduced-motion reader must get. */
export function buildTrendOption(params: {
  categories: string[];
  series: TrendSeries;
  activeIndex: number | null;
  animate: boolean;
  ink: ChartInk;
  surface: string;
  fontFamily?: string;
}): Record<string, unknown> {
  const { categories, series, activeIndex, animate, ink, surface } = params;
  const format = series.formatter ?? defaultSeriesFormat;
  const range = axisRange(series.values, series.axis?.minimumInterval);
  const fontFamily = params.fontFamily
    ? { fontFamily: params.fontFamily }
    : {};
  return {
    animation: animate,
    animationDuration: animate ? REVEAL_ANIMATION_MS : 0,
    animationEasing: "cubicOut",
    // Ruled axes: the value axis' split lines draw the hairline rules.
    grid: {
      top: series.axis?.unit ? 32 : 12,
      right: 16,
      bottom: 32,
      left: 48,
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line" },
      ...tooltipText(ink, surface),
      formatter: (list: Array<{ value: number | null; axisValue: string }>) => {
        const item = list[0];
        if (!item) return "";
        const value =
          item.value == null ? "No observation" : format(item.value);
        return `${item.axisValue}<br/><span style="color:${ink.accent}">●</span> ${series.name}: <strong>${value}</strong>`;
      },
    },
    aria: { enabled: false },
    xAxis: {
      type: "category",
      data: categories,
      ...axisLineOf(ink),
      ...fontFamily,
    },
    yAxis: {
      type: "value",
      ...(series.axis
        ? { ...range, name: series.axis.unit, nameTextStyle: { color: ink.muted } }
        : {}),
      ...axisLineOf(ink),
      ...fontFamily,
      splitLine: { lineStyle: { color: ink.grid } },
      axisLabel: {
        color: ink.muted,
        fontSize: ink.fontSize,
        hideOverlap: true,
        ...fontFamily,
        formatter: (value: number) =>
          series.axis
            ? formatAxisTick(value, range.interval, series.axis.scale)
            : format(value),
      },
    },
    series: [
      {
        name: series.name,
        type: "line",
        color: ink.accent,
        smooth: 0.25,
        showSymbol: true,
        symbolSize: 6,
        lineStyle: { color: ink.accent, width: 3 },
        areaStyle: { color: ink.accent, opacity: 0.12 },
        emphasis: { itemStyle: { color: ink.accent } },
        data: series.values.map((value, index) => ({
          value: value != null && Number.isFinite(value) ? value : null,
          itemStyle: {
            color: ink.accent,
            opacity: activeIndex == null || activeIndex === index ? 1 : 0.45,
          },
        })),
      },
    ],
  };
}

/** The ring option: a donut whose slices carry the nominal palette's hues
 * over paper-coloured hairline borders, values exact on hover/focus and in
 * the data table. `animate` expands the ring on the reveal. */
export function buildRingOption(params: {
  categories: string[];
  series: BreakdownSeries;
  sliceColors: string[];
  animate: boolean;
  ink: ChartInk;
  surface: string;
  paper: string;
  fontFamily?: string;
}): Record<string, unknown> {
  const { categories, series, sliceColors, animate, ink, surface } = params;
  const format = series.formatter ?? defaultSeriesFormat;
  return {
    animation: animate,
    animationType: "expansion",
    animationDuration: animate ? REVEAL_ANIMATION_MS : 0,
    animationEasing: "cubicOut",
    tooltip: {
      trigger: "item",
      ...tooltipText(ink, surface),
      textStyle: { color: ink.text, fontSize: ink.fontSize },
      formatter: (item: {
        name: string;
        value: number | null;
        color: string;
      }) => {
        const value =
          item.value == null ? "No observation" : format(item.value);
        return `<span style="color:${item.color}">●</span> ${item.name}: <strong>${value}</strong>`;
      },
    },
    aria: { enabled: false },
    series: [
      {
        name: series.name,
        type: "pie",
        radius: ["62%", "84%"],
        label: { show: false },
        labelLine: { show: false },
        data: categories.map((category, index) => ({
          name: category,
          value: series.values[index],
          itemStyle: {
            color: sliceColors[index % sliceColors.length],
            borderColor: params.paper,
            borderWidth: 1,
          },
        })),
      },
    ],
  };
}

/** The ranked dot row option: one dot per category on a ruled value axis,
 * first category at the top to match the data table's first row. The dots
 * ride a line series whose connecting line is hidden — a stem would need
 * the bar family this slice removes, and the count reads exactly off the
 * hover tooltip and the data table. */
export function buildDotRowOption(params: {
  categories: string[];
  series: BreakdownSeries;
  pointColors: string[];
  animate: boolean;
  ink: ChartInk;
  surface: string;
  fontFamily?: string;
}): Record<string, unknown> {
  const { categories, series, pointColors, animate, ink, surface } = params;
  const format = series.formatter ?? defaultSeriesFormat;
  const range = axisRange(series.values, series.axis?.minimumInterval);
  // One interval of headroom past the largest count: a dot on the axis edge
  // reads as clipped, where a bar's flat top would not have.
  const fontFamily = params.fontFamily
    ? { fontFamily: params.fontFamily }
    : {};
  return {
    animation: animate,
    animationDuration: animate ? REVEAL_ANIMATION_MS : 0,
    animationEasing: "cubicOut",
    grid: {
      top: series.axis?.unit ? 32 : 12,
      right: 40,
      bottom: 24,
      left: 90,
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line" },
      ...tooltipText(ink, surface),
      formatter: (list: Array<{ value: number | null; axisValue: string }>) => {
        const item = list[0];
        if (!item) return "";
        const value =
          item.value == null ? "No observation" : format(item.value);
        return `${item.axisValue}<br/><span style="color:${ink.accent}">●</span> ${series.name}: <strong>${value}</strong>`;
      },
    },
    aria: { enabled: false },
    xAxis: {
      type: "value",
      ...(series.axis
        ? {
            ...range,
            max: Number.isFinite(range.max)
              ? range.max + range.interval
              : range.max,
            name: series.axis.unit,
            nameTextStyle: { color: ink.muted },
          }
        : {}),
      ...axisLineOf(ink),
      ...fontFamily,
      splitLine: { lineStyle: { color: ink.grid } },
      axisLabel: {
        color: ink.muted,
        fontSize: ink.fontSize,
        hideOverlap: true,
        ...fontFamily,
        formatter: format,
      },
    },
    yAxis: {
      type: "category",
      data: categories,
      inverse: true,
      ...axisLineOf(ink),
      ...fontFamily,
    },
    series: [
      {
        name: series.name,
        type: "line",
        color: ink.accent,
        showSymbol: true,
        symbol: "circle",
        symbolSize: 9,
        // The connecting line is the dot row's only bar-family escape: hidden
        // entirely, so the marks read as positioned dots, not a trend.
        lineStyle: { opacity: 0 },
        emphasis: { itemStyle: { color: ink.accent } },
        data: series.values.map((value, index) => ({
          value,
          itemStyle: { color: pointColors[index % pointColors.length] },
        })),
      },
    ],
  };
}
