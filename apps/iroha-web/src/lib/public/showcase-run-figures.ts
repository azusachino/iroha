// The public Run tab's five stat figures: the mapping from the showcase
// state to the ordered figures both languages' stat rows render. Split from
// PublicShowcaseRunPanel.svelte so the panel keeps its wrappers and markup
// and this stays a pure mapping over the state (under the tracked source
// file's 400-line gate). `accent` is Grapher's per-tile hue; Almanac's ruled
// row reads none of it, but one derivation feeds both languages so the
// figures can never disagree with the tiles they replace.
import { formatHumanDuration, formatMetricValue } from "$lib/format";
import { populationCaption } from "$lib/public/showcase-helpers";
import type { ShowcaseState } from "$lib/public/showcase-state.svelte";

export type RunStatFigure = {
  key: string;
  label: string;
  accent: string;
  value: string;
  sub?: string;
  context?: string;
};

export function runStatFigures(state: ShowcaseState): RunStatFigure[] {
  const runningContext = state.selectedYear
    ? `${state.selectedYear} · All running records`
    : "No records";
  return [
    {
      key: "distance",
      label: "Running distance",
      accent: "#00e5bf",
      value: state.distanceValue,
      sub: state.distanceSub,
      context: runningContext,
    },
    {
      key: "activities",
      label: "Activities",
      accent: "#f59e0b",
      value: formatMetricValue(
        state.selectedYearTotals.activity_count,
        "count",
      ),
      context: state.summaryContext,
    },
    {
      key: "running",
      label: "Running count",
      accent: "#38bdf8",
      value: formatMetricValue(
        state.selectedYearRunningTotals.activity_count,
        "count",
      ),
      context: runningContext,
    },
    {
      key: "moving",
      label: "Moving time",
      accent: "#f43f5e",
      sub: populationCaption(
        state.selectedYearTotals.moving_time_known_count,
        state.selectedYearTotals.activity_count,
        "Moving time",
      ),
      context: state.summaryContext,
      value: formatHumanDuration(state.selectedYearTotals.moving_time_s),
    },
    {
      key: "elapsed",
      label: "Elapsed time",
      accent: "#a78bfa",
      sub: populationCaption(
        state.selectedYearTotals.duration_known_count,
        state.selectedYearTotals.activity_count,
        "Elapsed time",
      ),
      context: state.summaryContext,
      value: formatHumanDuration(state.selectedYearTotals.duration_s),
    },
  ];
}
