<script lang="ts">
  // Almanac's reading year: the per-month completions chart under a
  // small-caps ruled label, then the year's books as ruled rows by month —
  // a portrait cover or the lettered paper block, the serif title (CJK
  // titles wrap, never overflow), and the small-caps meta line of authors
  // and finish date. The undated group is its own trailing group: the
  // archive counts it from the index and the panel fetches it when it
  // opens.
  import BarChart from "../components/BarChart.svelte";
  import CoverBlock from "./CoverBlock.svelte";
  import type { PublicBook } from "../../domain/public-book";
  import {
    completionDate,
    type MonthCompletion,
  } from "../components/public-reading";
  import { formatMonth } from "../../format/month";

  let {
    selectedYear,
    visible,
    monthly,
    maxMonth,
    undatedCount = 0,
    undatedStartsOpen = false,
    undatedBooks = [],
    undatedLoading = false,
    undatedFailed = false,
    onRequestUndated,
  }: {
    selectedYear: string;
    visible: PublicBook[];
    monthly: MonthCompletion[];
    maxMonth: number;
    undatedCount?: number;
    undatedStartsOpen?: boolean;
    undatedBooks?: PublicBook[];
    undatedLoading?: boolean;
    undatedFailed?: boolean;
    onRequestUndated?: () => void;
  } = $props();

  // The year's rows walk newest first, so a heading opens the month and the
  // rows under it belong to it — the same walk the media list does, keyed
  // by the month a completion date names.
  const groups = $derived.by(() => {
    const out: { key: string; label: string; rows: PublicBook[] }[] = [];
    for (const book of visible) {
      const month = completionDate(book)?.slice(0, 7) ?? "undated";
      let group = out.at(-1);
      if (!group || group.key !== month) {
        group = {
          key: month,
          label:
            month === "undated" ? "Date unavailable" : formatMonth(month),
          rows: [],
        };
        out.push(group);
      }
      group.rows.push(book);
    }
    return out;
  });

  // The work's own title when the source recorded one; the resolved title is
  // shown beneath it instead of being thrown away. The same rule Grapher's
  // year list applies, restated here because the app's adapter is out of the
  // shared package's reach.
  function originalTitleOf(book: PublicBook): string | null {
    const value = book.original_title?.trim();
    return value && value !== book.title.trim() ? value : null;
  }

  // Months, like years, are ordinal: one uniform accent, never a per-bar
  // palette that would read order as category.
  const uniformColors = (count: number) =>
    Array.from({ length: count }, () => "var(--accent)");
</script>

{#snippet bookRow(book: PublicBook)}
  {@const originalTitle = originalTitleOf(book)}
  {@const finished = completionDate(book)}
  <li class="book-row">
    <CoverBlock
      coverUrl={book.cover_url}
      title={book.title}
      {originalTitle}
    />
    <div class="book-main">
      {#if originalTitle}
        <span class="book-title" lang={book.original_language ?? undefined}
          >{originalTitle}</span
        >
        <span class="book-resolved">{book.title}</span>
      {:else}
        <span class="book-title">{book.title}</span>
      {/if}
      <span class="book-meta"
        >{[
          book.authors.length ? book.authors.join(", ") : null,
          finished ? "Finished" : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        {#if finished}
          <time datetime={finished}>{finished}</time>
        {/if}</span
      >
    </div>
  </li>
{/snippet}

<section class="month-chart-section" aria-label="Completions by month">
  <h3>Completions by month</h3>
  <BarChart
    categories={monthly.map(({ label }) => label)}
    primary={{
      name: "Books finished",
      values: monthly.map(({ count }) => count),
      color: "var(--accent)",
      colors: uniformColors(monthly.length),
      axis: { unit: "books", minimumInterval: 1 },
    }}
    categoryLabel="Month"
    height={200}
  />
</section>

<section class="book-list-section" aria-label="Finished books">
  <div class="list-heading">
    <h3>Finished books</h3>
    <span class="list-count"
      >{visible.length} {visible.length === 1 ? "book" : "books"} in
      {selectedYear}</span
    >
  </div>
  {#if visible.length === 0}
    <p class="book-note">No books finished in {selectedYear}.</p>
  {:else}
    <ul class="book-list">
      {#each groups as group (group.key)}
        <li class="month-heading"><h4>{group.label}</h4></li>
        {#each group.rows as book (book.id)}
          {@render bookRow(book)}
        {/each}
      {/each}
    </ul>
  {/if}

  {#if undatedCount > 0}
    <details
      class="undated-group"
      open={undatedStartsOpen}
      ontoggle={(event) => {
        if (event.currentTarget.open) onRequestUndated?.();
      }}
    >
      <summary>Date unavailable ({undatedCount})</summary>
      {#if undatedLoading}
        <p class="book-note">Loading books with no date…</p>
      {:else if undatedFailed}
        <p class="book-note">
          The reading list with no date is temporarily unavailable.
        </p>
      {:else if undatedBooks.length === 0}
        <p class="book-note">No books with no date.</p>
      {:else}
        <ul class="book-list">
          {#each undatedBooks as book (book.id)}
            {@render bookRow(book)}
          {/each}
        </ul>
      {/if}
    </details>
  {/if}
</section>

<style>
  .month-chart-section,
  .book-list-section {
    min-inline-size: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-3);
    margin-block-start: var(--space-4);
  }
  .month-chart-section h3,
  .list-heading h3 {
    margin: 0 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .list-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .list-count {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    white-space: nowrap;
  }
  .book-note {
    margin: 0;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
  .book-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .month-heading {
    margin: var(--space-4) 0 0;
    padding-block-end: var(--space-1);
    border-block-end: 1px solid var(--almanac-rule-soft);
  }
  .month-heading:first-child {
    margin-block-start: 0;
  }
  .month-heading h4 {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .book-row {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    padding: var(--space-3) 0;
    border-block-end: 1px solid var(--almanac-rule-soft);
  }
  .book-main {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .book-title {
    display: block;
    font-family: var(--almanac-font-serif);
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--almanac-ink);
  }
  .book-resolved {
    display: block;
    margin-block-start: 0.1rem;
    font-family: var(--font-sans);
    font-size: 0.82rem;
    line-height: 1.35;
    color: var(--almanac-ink-muted);
  }
  /* The meta line reads small caps: the authors, then the finish date, on
     one letterspaced line. */
  .book-meta {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--font-sans);
    font-size: 0.6875rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .book-meta time {
    font-variant-numeric: tabular-nums;
  }
  .undated-group {
    margin-block-start: var(--space-3);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--almanac-rule-soft);
  }
  .undated-group > summary {
    inline-size: fit-content;
    cursor: pointer;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
  .undated-group > summary:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
  .undated-group .book-note {
    margin-block-start: var(--space-2);
  }
  .undated-group .book-list {
    margin-block-start: var(--space-1);
  }
</style>
