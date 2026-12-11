<script lang="ts">
  import PanelFrame from "../../components/PanelFrame.svelte";
  import { publicCoverImage } from "../../domain/public-media";
  import type { PublicMediaRow } from "../../domain/public-media";

  let { label, rows }: { label: string; rows: PublicMediaRow[] } = $props();

  const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  // The server orders one year newest first, so grouping by walking the list
  // keeps that order: a heading opens a month, and the rows under it belong to
  // that month. Undated rows fall into their own trailing group.
  const groups = $derived.by(() => {
    const out: { key: string; label: string; rows: PublicMediaRow[] }[] = [];
    for (const row of rows) {
      const key = row.date?.slice(0, 7) ?? "undated";
      let group = out.at(-1);
      if (!group || group.key !== key) {
        const month = row.date ? Number(row.date.slice(5, 7)) : 0;
        group = {
          key,
          label: month
            ? `${MONTHS[month - 1]} ${row.date?.slice(0, 4)}`
            : "Date unavailable",
          rows: [],
        };
        out.push(group);
      }
      group.rows.push(row);
    }
    return out;
  });
</script>

<PanelFrame {label}>
  <ul class="media-list">
    {#each groups as group (group.key)}
      <li class="month-heading"><h3>{group.label}</h3></li>
      {#each group.rows as row (row.id)}
      {@const cover = publicCoverImage(row.coverUrl)}
      <li class="media-row">
        <span class="media-cover">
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
            <span class="media-cover-empty"></span>
          {/if}
        </span>
        <div class="media-main">
          {#if row.originalTitle}
            <span class="media-title" lang={row.originalLanguage ?? undefined}
              >{row.originalTitle}</span
            >
            <span class="media-resolved">{row.title}</span>
          {:else}
            <span class="media-title">{row.title}</span>
          {/if}
          <span class="media-meta"
            >{[row.format, row.status, row.progress?.label]
              .filter(Boolean)
              .join(" · ")}</span
          >
          {#if row.progress?.bar}
            <progress
              class="media-progress"
              value={row.progress.bar.value}
              max={row.progress.bar.max}
              aria-label={row.progress.label}
            ></progress>
          {/if}
        </div>
        {#if row.date}
          <span class="media-date"
            >{row.dateLabel} <time datetime={row.date}>{row.date}</time></span
          >
        {/if}
      </li>
      {/each}
    {/each}
  </ul>
</PanelFrame>

<style>
  .media-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .media-row {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    align-items: center;
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--border);
  }
  .media-row:last-child {
    border-bottom: 0;
  }
  .month-heading {
    margin: 1.1rem 0 0;
    padding-bottom: 0.35rem;
    border-bottom: 1px solid var(--border);
  }
  .month-heading:first-child {
    margin-top: 0;
  }
  .month-heading h3 {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .media-main {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .media-cover {
    flex: 0 0 auto;
    width: 60px;
    height: 80px;
    overflow: hidden;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .media-cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .media-cover-empty {
    display: block;
    width: 100%;
    height: 100%;
  }
  .media-title {
    display: block;
    font-weight: 600;
    line-height: 1.35;
  }
  .media-resolved {
    display: block;
    font-size: 0.82rem;
    line-height: 1.35;
    color: var(--text-muted);
  }
  .media-meta,
  .media-date {
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .media-meta {
    display: block;
    margin-top: 0.18rem;
  }
  /* Native progress keeps its role and value announcement; only the track and
     the filled bar are painted here. The two vendor pseudo-elements cannot
     share a rule: grouping them makes the whole rule invalid. */
  .media-progress {
    appearance: none;
    border: 0 solid;
    overflow: clip;
    display: block;
    inline-size: 100%;
    block-size: 4px;
    max-inline-size: 12rem;
    margin-top: 0.4rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, var(--border));
  }
  .media-progress::-webkit-progress-bar {
    background: transparent;
  }
  .media-progress::-webkit-progress-value {
    background: color-mix(in srgb, var(--accent) 80%, var(--text));
    border-radius: 999px;
  }
  .media-progress::-moz-progress-bar {
    background: color-mix(in srgb, var(--accent) 80%, var(--text));
    border-radius: 999px;
  }
  .media-date {
    flex-shrink: 0;
    font-size: 0.75rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
</style>
