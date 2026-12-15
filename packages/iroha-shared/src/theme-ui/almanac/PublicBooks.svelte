<script lang="ts">
  // Almanac's reading composition: the trend of books finished by year and
  // the selected year's list, set in the broadsheet's tokens — a ruled stat
  // row, the trend chart under a small-caps ruled label, the year's books as
  // ruled rows by month with a portrait cover or a lettered paper block, and
  // a small-caps meta line. Built from the shared shaper
  // (components/public-reading.ts) and the shared BarChart, so a shaper
  // change lands once and Grapher's reading panel stays untouched.
  //
  // The archive owns the calendar scope: the panel renders the year it was
  // given and asks for another one instead of filtering a multi-year list.
  // Undated books are not a year either, so they arrive as their own group:
  // the archive counts them from the index and fetches them when the group
  // opens. The props match Grapher's reading composition, so the panel picks
  // either by the same registry rule and nothing the archive publishes is
  // lost under either language.
  import type { PublicBook } from "../../domain/public-book";
  import PublicBooksTrend from "./PublicBooksTrend.svelte";
  import PublicBooksYear from "./PublicBooksYear.svelte";
  import {
    monthlyCompletions,
    visibleBooks,
    yearlyCompletions,
  } from "../components/public-reading";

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
  // Picking a year here asks the archive for that year; the panel never
  // filters a list it does not own when a scope was supplied.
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
  // The archive can re-create this panel when the scope changes (a year
  // change remounts it), so the window cannot live only in the click that
  // set it: it follows the selected year, and converges because the year
  // then sits inside the window it chose.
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

<section class="stat-row" aria-label="Reading in numbers">
  <p class="stat">
    <span class="stat-key">Finished</span>
    <span class="stat-value">{books.length}</span>
  </p>
  <p class="stat">
    <span class="stat-key">All years</span>
    <span class="stat-value"
      >{yearly.reduce((sum, [, count]) => sum + count, 0)}</span
    >
  </p>
</section>

<PublicBooksTrend
  {yearly}
  {trend}
  {trendRange}
  {selectedYear}
  {decades}
  onChooseYear={chooseYear}
  onChooseTrendRange={chooseTrendRange}
/>

<PublicBooksYear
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

<style>
  /* The stat row: ruled columns, a small-caps key over a large serif figure
     (prototype's .tiles). The hairline dividers are the columns' own
     borders, so the row wraps at the phone width without a stray edge. */
  .stat-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stat {
    margin: 0;
    min-inline-size: 0;
    padding: var(--space-2) var(--space-4);
    border-inline-start: 1px solid var(--almanac-rule-soft);
  }
  .stat:first-child {
    border-inline-start: 0;
    padding-inline-start: 0;
  }
  .stat-key {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .stat-value {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-display);
    font-weight: 700;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }
  @media (max-width: 640px) {
    .stat {
      padding: var(--space-2) var(--space-3);
    }
    .stat-value {
      font-size: var(--almanac-type-headline);
    }
  }
</style>
