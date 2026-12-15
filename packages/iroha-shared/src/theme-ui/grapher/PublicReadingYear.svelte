<script lang="ts">
  import type { PublicBook } from "../../domain/public-book";
  import { publicCoverImage } from "../../domain/public-media";
  import { completionDate, type MonthCompletion } from "../components/public-reading";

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

  // The work's own title when the source recorded one; the resolved title is
  // shown beneath it instead of being thrown away.
  function originalTitle(book: PublicBook): string | null {
    const value = book.original_title?.trim();
    return value && value !== book.title.trim() ? value : null;
  }
</script>

{#snippet bookRow(book: PublicBook)}
  {@const cover = publicCoverImage(book.cover_url)}
  <li class="book-row">
    <span class="book-cover">
      {#if cover}
        <img
          src={cover.src}
          width={cover.width}
          height={cover.height}
          loading={cover.loading}
          decoding={cover.decoding}
          alt={cover.alt}
          referrerpolicy="no-referrer"
        />
      {:else}
        <span class="book-cover-empty"></span>
      {/if}
    </span>
    <div>
      <span class="book-title">{originalTitle(book) ?? book.title}</span
      >{#if originalTitle(book)}<span class="book-resolved"
          >{book.title}</span
        >{/if}{#if book.authors.length}<span class="book-authors"
          >{book.authors.join(", ")}</span
        >{/if}
    </div>
    {#if completionDate(book)}<time
        class="book-date"
        datetime={completionDate(book) ?? undefined}
        >{completionDate(book)}</time
      >{/if}
  </li>
{/snippet}

<div class="reading-content">
  <div class="section-title">
    <div>
      <p class="eyebrow">{selectedYear}</p>
      <h4>The year in books</h4>
    </div>
    <p>
      <strong>{visible.length}</strong>
      {visible.length === 1 ? "book" : "books"} finished
    </p>
  </div>
  <div
    class="month-chart"
    role="img"
    aria-label={`Books finished each month in ${selectedYear}: ${monthly.map(({ month, count }) => `${month} ${count}`).join(", ")}`}
  >
    {#each monthly as { month, label, count } (month)}
      <div class="month-column" aria-hidden="true">
        <span class="month-count">{count || "·"}</span>
        <span class="month-track"
          ><span
            class="month-bar"
            style={`--fill:${(count / maxMonth) * 100}%`}
          ></span></span
        >
        <span class="month-label">{label}</span>
      </div>
    {/each}
  </div>
  <div class="list-heading">
    <h4>Finished books</h4>
    <span>{selectedYear}</span>
  </div>
  <ul class="book-list">
    {#each visible as book (book.id)}
      {@render bookRow(book)}
    {/each}
  </ul>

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
        <p class="undated-note">Loading books with no date…</p>
      {:else if undatedFailed}
        <p class="undated-note">
          The reading list with no date is temporarily unavailable.
        </p>
      {:else if undatedBooks.length === 0}
        <p class="undated-note">No books with no date.</p>
      {:else}
        <ul class="book-list">
          {#each undatedBooks as book (book.id)}
            {@render bookRow(book)}
          {/each}
        </ul>
      {/if}
    </details>
  {/if}
</div>

<style>
  .reading-content {
    margin-top: 0.65rem;
    padding-top: 1.3rem;
    border-top: 1px solid var(--border);
  }
  .section-title,
  .list-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
  }
  .eyebrow {
    margin: 0 0 0.5rem;
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  h4,
  p {
    margin: 0;
  }
  h4 {
    font-size: 1.08rem;
    letter-spacing: -0.02em;
  }
  .section-title p:last-child,
  .list-heading span {
    color: var(--text-muted);
    font-size: 0.8rem;
    white-space: nowrap;
  }
  .section-title p strong {
    color: var(--text);
    font-size: 1.2rem;
  }
  .month-chart {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: clamp(3px, 1vw, 12px);
    align-items: end;
    margin: 1.25rem 0 1.7rem;
  }
  .month-column {
    display: grid;
    gap: 0.4rem;
    text-align: center;
  }
  .month-count,
  .month-label {
    color: var(--text-muted);
    font-size: 0.68rem;
    font-variant-numeric: tabular-nums;
  }
  .month-track {
    height: 78px;
    display: flex;
    align-items: end;
    justify-content: center;
    border-bottom: 1px solid var(--border);
  }
  .month-bar {
    width: min(100%, 22px);
    height: var(--fill);
    background: var(--accent);
    opacity: 0.8;
    border-radius: 4px 4px 0 0;
  }
  .list-heading {
    margin: 1rem 0 0.35rem;
  }
  .undated-group {
    margin-top: 1.1rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }
  .undated-group > summary {
    width: fit-content;
    cursor: pointer;
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .undated-group > summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .undated-note {
    margin: 0.6rem 0 0;
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .book-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .book-row {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: center;
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--border);
  }
  .book-row:last-child {
    border-bottom: 0;
  }
  .book-row > div {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .book-cover {
    flex: 0 0 auto;
    width: 60px;
    height: 80px;
    overflow: hidden;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .book-cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .book-cover-empty {
    display: block;
    width: 100%;
    height: 100%;
  }
  .book-title {
    display: block;
    font-weight: 600;
    line-height: 1.35;
  }
  .book-resolved {
    display: block;
    font-size: 0.82rem;
    line-height: 1.35;
    color: var(--text-muted);
  }
  .book-authors {
    display: block;
    margin-top: 0.18rem;
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .book-date {
    flex-shrink: 0;
    color: var(--text-muted);
    font-size: 0.75rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 640px) {
    .book-row {
      flex-wrap: wrap;
      gap: 0.35rem 1rem;
    }
  }
</style>
