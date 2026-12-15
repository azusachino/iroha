// The public reading panel's shared reactive state: one definition of the
// year selection, the yearly trend window and the quiet undated fetch, which
// Grapher's and Almanac's reading compositions both call so the two looks
// cannot drift. Each look keeps its own markup and CSS; this module owns the
// behaviour. Each factory takes a getter for the component's props and
// reads it inside its derivations and effects, so the panel re-derives
// exactly as it did inline.
import type {
  PublicReadingPanelProps,
  PublicReadingTrendProps,
} from "./public-reading";
import {
  monthlyCompletions,
  visibleBooks,
  yearlyCompletions,
} from "./public-reading";

export function createPublicReadingState(props: () => PublicReadingPanelProps) {
  let selection = $state("");
  let trendRange = $state("recent");
  // The trend needs every year's completion count. When the archive supplies
  // the year index, that is the source: the list itself only holds one year.
  const yearly = $derived(yearlyCompletions(props().books, props().years ?? []));
  // The books the archive handed this panel for the selected year; undated
  // ones arrive separately, so they are never guessed into a year here.
  const selectedYear = $derived(
    props().selected || selection || yearly[0]?.[0] || "",
  );
  // Picking a year here asks the archive for that year; the panel never
  // filters a list it does not own when a scope was supplied.
  $effect(() => {
    const onSelect = props().onSelect;
    if (!onSelect) return;
    const next = selection;
    if (next && next !== props().selected) onSelect(next);
  });
  const visible = $derived(visibleBooks(props().books, selectedYear));
  const monthly = $derived(monthlyCompletions(visible));
  const maxMonth = $derived(Math.max(1, ...monthly.map(({ count }) => count)));
  const decades = $derived([
    ...new Set(yearly.map(([year]) => Math.floor(Number(year) / 10) * 10)),
  ]);
  const latestYear = $derived(Number(yearly[0]?.[0] ?? 0));
  const earliestYear = $derived(Number(yearly[yearly.length - 1]?.[0] ?? 0));
  const trendStart = $derived(
    trendRange === "recent"
      ? Math.max(earliestYear, latestYear - 9)
      : Math.max(0, Number(trendRange)),
  );
  const trendEnd = $derived(
    trendRange === "recent"
      ? latestYear
      : Math.min(latestYear, Number(trendRange) + 9),
  );
  const trend = $derived.by(() => {
    if (!yearly.length) return [];
    const counts = new Map(yearly);
    return Array.from({ length: trendEnd - trendStart + 1 }, (_, index) => {
      const year = String(trendStart + index).padStart(4, "0");
      return { year, count: counts.get(year) ?? 0 };
    });
  });
  // The archive can re-create this panel when the scope changes (a year
  // change remounts it), so the window cannot live only in the click that
  // set it: it follows the selected year, and converges because the year
  // then sits inside the window it chose.
  $effect(() => {
    const scoped = props().selected;
    if (!scoped) return;
    if (!yearly.length) return;
    const year = Number(scoped);
    if (!Number.isFinite(year)) return;
    if (year < trendStart || year > trendEnd) {
      trendRange = String(Math.floor(year / 10) * 10);
    }
  });
  // A group that opens on arrival must fetch too: the reader's first look at
  // the panel is already the open state.
  $effect(() => {
    if (props().undatedStartsOpen) props().onRequestUndated?.();
  });
  function chooseYear(year: string) {
    selection = year;
    if (Number(year) < trendStart || Number(year) > trendEnd) {
      trendRange = String(Math.floor(Number(year) / 10) * 10);
    }
  }
  function chooseTrendRange(range: string) {
    trendRange = range;
    const start =
      range === "recent"
        ? Math.max(earliestYear, latestYear - 9)
        : Math.max(0, Number(range));
    const end = range === "recent" ? latestYear : Number(range) + 9;
    if (
      !selectedYear ||
      Number(selectedYear) < start ||
      Number(selectedYear) > end
    ) {
      selection =
        yearly.find(
          ([year]) => Number(year) >= start && Number(year) <= end,
        )?.[0] ?? selection;
    }
  }

  return {
    get yearly() {
      return yearly;
    },
    get selectedYear() {
      return selectedYear;
    },
    get visible() {
      return visible;
    },
    get monthly() {
      return monthly;
    },
    get maxMonth() {
      return maxMonth;
    },
    get decades() {
      return decades;
    },
    get trend() {
      return trend;
    },
    get trendRange() {
      return trendRange;
    },
    chooseYear,
    chooseTrendRange,
  };
}

// The trend chart's scroll-to-selected-year behaviour, shared by both looks:
// the scroller element binds through the returned `element` accessor, and the
// effect keeps the selected year's column inside the reader's view.
export function createTrendScroller(props: () => PublicReadingTrendProps) {
  let scroller = $state<HTMLDivElement>();

  $effect(() => {
    const element = scroller;
    const trend = props().trend;
    const index = trend.findIndex(({ year }) => year === props().selectedYear);
    const length = trend.length;
    if (!element || index < 0) return;
    const frame = requestAnimationFrame(() => {
      const chart = element.querySelector<HTMLElement>(".bar-chart");
      if (!chart) return;
      const point =
        48 + ((chart.clientWidth - 64) * index) / Math.max(1, length - 1);
      if (
        point < element.scrollLeft + 40 ||
        point > element.scrollLeft + element.clientWidth - 40
      ) {
        element.scrollLeft = Math.max(0, point - element.clientWidth / 2);
      }
    });
    return () => cancelAnimationFrame(frame);
  });

  return {
    get element() {
      return scroller;
    },
    set element(node: HTMLDivElement | undefined) {
      scroller = node;
    },
  };
}
