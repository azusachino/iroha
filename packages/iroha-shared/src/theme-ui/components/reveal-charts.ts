// Shared mechanics for the public showcase's animated, non-bar charts
// (issue #292): the reveal observation that hands a chart's first viewport
// entry to ECharts' own animation, the reduced-motion rule, the theme-ink
// readers, the breakdown geometry rule, the series contracts, and the run
// panel's monthly-observations mapping. The pure option builders live in
// reveal-chart-options.ts; the components own the ECharts lifecycle (init,
// reveal, resize, presentation changes). Grapher's showcase keeps BarChart;
// these pieces exist so the Almanac compositions never fork a bar chart
// with the bars swapped.
import { formatDistance } from "../../format/format";
import { DISPLAY_LOCALE } from "../../format/locale";
import { chartFontSize } from "../../theme/chart-typography";

/** ECharts' own animation duration for a reveal draw-in. */
export const REVEAL_ANIMATION_MS = 900;

/** A ring stays legible past this many categories; more read as a ranked dot
 * row (owner brief, 2026-12-15: a proportional ring for parts of a whole
 * with ≤ 6 categories, a ranked dot/lollipop row otherwise). */
export const RING_MAX_CATEGORIES = 6;

/** The breakdown geometry for a category count: "auto" picks a ring for
 * parts-of-a-whole up to RING_MAX_CATEGORIES, a dot row past it; explicit
 * forms pass through so an ordinal breakdown can always be a dot row. */
export function resolveBreakdownForm(
  form: "auto" | "ring" | "dot",
  categoryCount: number,
): "ring" | "dot" {
  if (form === "ring") return "ring";
  if (form === "dot") return "dot";
  return categoryCount > 0 && categoryCount <= RING_MAX_CATEGORIES
    ? "ring"
    : "dot";
}

/** ECharts animates nothing for a reader who asked for reduced motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Whether the element already sits inside the viewport: a chart revealed at
 * mount draws in on its first render, so an above-fold chart never flashes a
 * finished frame before its draw-in starts. A hidden container (a tab panel
 * that is not the selected one) measures zero-wide and counts as below the
 * fold, so its reveal waits for a real intersection. */
export function startsInView(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.top < window.innerHeight &&
    rect.bottom > 0
  );
}

/** Fire `onReveal` once, the first time the element intersects the viewport;
 * returns the disposer. A host without IntersectionObserver (ancient or
 * non-browser) reveals immediately rather than never. */
export function observeReveal(
  element: HTMLElement,
  onReveal: () => void,
): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onReveal();
    return () => {};
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      onReveal();
    }
  });
  observer.observe(element);
  return () => observer.disconnect();
}

/** The paint values a canvas chart resolves once per render: theme ink,
 * rules and accent, read off the container's computed style so the theme's
 * own tokens drive the chart (chart-color.ts resolves `var()` the same way). */
export interface ChartInk {
  text: string;
  muted: string;
  border: string;
  grid: string;
  accent: string;
  fontSize: number;
}

export function readChartInk(styles: CSSStyleDeclaration): ChartInk {
  const border = styles.getPropertyValue("--border").trim() || "#2a2f3a";
  const accent = styles.getPropertyValue("--accent").trim() || "#5c8dff";
  return {
    text: styles.getPropertyValue("--text").trim(),
    muted: styles.getPropertyValue("--text-muted").trim() || "#9aa3b2",
    border,
    grid: styles.getPropertyValue("--chart-grid").trim() || border,
    accent,
    fontSize: chartFontSize(styles),
  };
}

/** The tooltip surface behind text, the way BarChart reads it. */
export function readSurface(styles: CSSStyleDeclaration): string {
  return styles.getPropertyValue("--surface-2").trim();
}

/** The label font a theme asks for by token, resolved to a paintable stack:
 * Almanac passes `--almanac-font-serif`, so the showcase's axis labels read
 * in the broadsheet's serif; a theme without the token keeps ECharts' own. */
export function readFontToken(
  styles: CSSStyleDeclaration,
  token: string | undefined,
): string | undefined {
  if (!token) return undefined;
  return styles.getPropertyValue(token).trim() || undefined;
}

/** The nominal category palette behind BarChart's own per-bar colours, as
 * custom-property tokens: formats are nominal and keep the same six hues,
 * resolved per mode by the theme layer. */
export const NOMINAL_PALETTE_TOKENS = [
  "--sport-run",
  "--sport-walk",
  "--sport-ride",
  "--sport-swim",
  "--mark-violet",
  "--mark-amber",
] as const;

export function resolveNominalPalette(
  styles: CSSStyleDeclaration,
  fallback: string,
): string[] {
  return NOMINAL_PALETTE_TOKENS.map(
    (token) => styles.getPropertyValue(token).trim() || fallback,
  );
}

/** One series on a trend chart: the plotted values and how to read them. */
export interface TrendSeries {
  name: string;
  values: (number | null)[];
  formatter?: (value: number) => string;
  axis?: { unit?: string; scale?: number; minimumInterval?: number };
}

/** One category on a breakdown chart. */
export interface BreakdownSeries {
  name: string;
  values: number[];
  formatter?: (value: number) => string;
  axis?: { unit?: string; minimumInterval?: number };
}

/** The value formatting a series carries when it names none of its own. */
export function defaultSeriesFormat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** The exact value a data table (and tooltip) shows for one datum: the
 * series' own formatter when it carries one, "No observation" for a null. */
export function formatSeriesValue(
  series: TrendSeries | BreakdownSeries,
  index: number,
): string {
  const value = series.values[index];
  if (value == null || !Number.isFinite(value)) return "No observation";
  return (series.formatter ?? defaultSeriesFormat)(value);
}

/** The run panel's monthly observations as reveal-chart props: the year's
 * twelve slots as categories and values, with the metric's own axis, exact
 * tooltip wording and accessible name. Distance plots metres on a
 * kilometre-scaled axis, the way MonthlyBarChart always has. */
export function monthlyObservationsChart(
  slots: {
    label: string;
    bucket?: { distance_m?: number; activity_count?: number } | undefined;
  }[],
  metric: "distance_m" | "activity_count",
  year: string,
): { categories: string[]; series: TrendSeries; ariaLabel: string } {
  const distance = metric === "distance_m";
  const name = `Monthly ${distance ? "distance" : "activity count"}`;
  return {
    categories: slots.map(({ label }) => label),
    series: {
      name,
      values: slots.map((slot) => slot.bucket?.[metric] ?? 0),
      formatter: (value) =>
        distance
          ? formatDistance(value)
          : `${value.toLocaleString(DISPLAY_LOCALE)} activities`,
      axis: {
        unit: distance ? "km" : "activities",
        scale: distance ? 0.001 : 1,
        minimumInterval: distance ? 0 : 1,
      },
    },
    ariaLabel: `${name} for ${year}`,
  };
}

