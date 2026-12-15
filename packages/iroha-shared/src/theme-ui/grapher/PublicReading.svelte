<script lang="ts">
  import PanelFrame from "../../components/PanelFrame.svelte";
  import type { PublicBook } from "../../domain/public-book";
  import PublicReadingTrend from "./PublicReadingTrend.svelte";
  import PublicReadingYear from "./PublicReadingYear.svelte";
  import {
    monthlyCompletions,
    visibleBooks,
    yearlyCompletions,
  } from "../components/public-reading";

  // The archive owns the calendar scope: the reading panel renders the year it
  // was given and asks for another one instead of filtering a multi-year list.
  // Undated books are not a year either, so they arrive as their own group: the
  // archive counts them from the index and fetches them when the group opens.
  let {
    books,
    years = [],
    selected,
    onSelect,
    undatedCount = 0,
    undatedStartsOpen = false,
    undatedBooks = [],
    undatedLoading = false,
    undatedFailed = false,
    onRequestUndated,
  }: {
    books: PublicBook[];
    years?: { year: number; books: number }[];
    selected?: string;
    onSelect?: (scope: string) => void;
    undatedCount?: number;
    undatedStartsOpen?: boolean;
    undatedBooks?: PublicBook[];
    undatedLoading?: boolean;
    undatedFailed?: boolean;
    onRequestUndated?: () => void;
  } = $props();

  let selection = $state("");
  let trendRange = $state("recent");
  // The trend needs every year's completion count. When the archive supplies
  // the year index, that is the source: the list itself only holds one year.
  const yearly = $derived(yearlyCompletions(books, years));
  // The books the archive handed this panel for the selected year; undated
  // ones arrive separately, so they are never guessed into a year here.
  const selectedYear = $derived(selected || selection || yearly[0]?.[0] || "");
  // Picking a year here asks the archive for that year; the panel never filters
  // a list it does not own when a scope was supplied.
  $effect(() => {
    if (!onSelect) return;
    const next = selection;
    if (next && next !== selected) onSelect(next);
  });
  const visible = $derived(visibleBooks(books, selectedYear));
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
    return Array.from(
      { length: trendEnd - trendStart + 1 },
      (_, index) => {
        const year = String(trendStart + index).padStart(4, "0");
        return { year, count: counts.get(year) ?? 0 };
      },
    );
  });
  // The archive can re-create this panel when the scope changes (a year change
  // remounts it), so the window cannot live only in the click that set it: it
  // follows the selected year, and converges because the year then sits inside
  // the window it chose.
  $effect(() => {
    const scoped = selected;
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
    if (undatedStartsOpen) onRequestUndated?.();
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
</script>

<PanelFrame label="Reading list">
  <header class="reading-header">
    <div>
      <p class="eyebrow">THE READING ARCHIVE</p>
      <h3>A life in books<span>.</span></h3>
      <p class="intro">
        A record of the books I've finished, one year at a time.
      </p>
    </div>
    <div class="total">
      <strong>{books.length}</strong><span
        >books finished<br />{onSelect ? selectedYear : "all time"}</span
      >
    </div>
  </header>

  <PublicReadingTrend
    {yearly}
    {trend}
    {trendRange}
    {selectedYear}
    {decades}
    onChooseYear={chooseYear}
    onChooseTrendRange={chooseTrendRange}
  />

  <PublicReadingYear
    {selectedYear}
    {visible}
    {monthly}
    {maxMonth}
    {undatedCount}
    {undatedStartsOpen}
    {undatedBooks}
    {undatedLoading}
    {undatedFailed}
    {onRequestUndated}
  />
</PanelFrame>

<style>
  .reading-header {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
    padding: 0.4rem 0 1.5rem;
    border-bottom: 1px solid var(--border);
  }
  .eyebrow {
    margin: 0 0 0.5rem;
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: clamp(1.7rem, 4vw, 2.7rem);
    line-height: 1.08;
    letter-spacing: -0.04em;
  }
  h3 span {
    color: var(--accent);
  }
  .intro {
    margin-top: 0.65rem;
    color: var(--text-muted);
    line-height: 1.5;
  }
  .total {
    display: flex;
    gap: 0.65rem;
    align-items: center;
    flex-shrink: 0;
  }
  .total strong {
    color: var(--accent);
    font-size: clamp(2.2rem, 5vw, 3.4rem);
    letter-spacing: -0.06em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .total span {
    color: var(--text-muted);
    font-size: 0.75rem;
    line-height: 1.35;
  }
  @media (max-width: 640px) {
    .reading-header {
      align-items: start;
      flex-direction: column;
    }
  }
</style>
