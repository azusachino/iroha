// The Almanac Overview band's figures: the shared view model's readings
// turned into the ruled stat row and its explore links — the same values
// and wording Grapher's focal band shows, derived once here so the
// composition stays small and the wording has one home.
import { formatHumanDuration, formatMetricValue } from "../../format/format";
import type { DashboardView } from "../grapher/dashboard-view";

export interface DashboardBandFigure {
  key: string;
  label: string;
  value: string;
  context?: string;
}

export interface DashboardBandExploreLink {
  href: string;
  linkLabel: string;
}

// The primary period distance with its activity-and-duration line, then
// one figure per secondary reading (movement, sleep, library).
export function dashboardBandFigures(
  view: DashboardView,
): DashboardBandFigure[] {
  return [
    {
      key: "primary",
      label: "Period distance",
      value: view.primaryDistanceValue,
      context:
        view.periodActivityCount > 0
          ? `${formatMetricValue(view.periodActivityCount, "count")} ${view.periodActivityCount === 1 ? "activity" : "activities"} · ${formatHumanDuration(view.periodDurationS)}`
          : "No recorded movement in this window",
    },
    ...view.secondaryItems.map((item, index) => ({
      key: `secondary-${index}`,
      label: item.label,
      value: item.value,
      context: item.detail,
    })),
  ];
}

// The band's explore links keep Grapher's names and destinations.
export function dashboardBandExploreLinks(
  view: DashboardView,
): DashboardBandExploreLink[] {
  return view.secondaryItems
    .filter((item) => item.href != null && item.linkLabel != null)
    .map((item) => ({
      href: item.href as string,
      linkLabel: item.linkLabel as string,
    }));
}
